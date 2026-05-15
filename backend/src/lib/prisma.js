import { PrismaClient, Prisma } from '@prisma/client';
import { getTenantId } from './tenantContext.js';

// =============================================================================
// Raw Prisma client — tanpa auto-tenant. Gunakan HANYA untuk:
//  - seeding
//  - signup tenant baru (belum ada context)
//  - operasi sistem/maintenance lintas tenant
// =============================================================================
export const rawPrisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

// Model yang di-scope per tenant (punya kolom tenantId).
const TENANT_SCOPED_MODELS = new Set([
  'User',
  'Category',
  'Product',
  'StockMovement',
  'Supplier',
  'PurchaseOrder',
  'PurchaseOrderItem',
  'Transaction',
  'TransactionItem',
  'ActivityLog',
  'CashFlow',
  'Customer',
  'IdempotencyKey',
]);

const INJECT_WHERE = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'count',
  'aggregate',
  'groupBy',
]);
const INJECT_DATA = new Set(['create', 'createMany']);
const INJECT_BOTH = new Set(['upsert']);

function requireTenantId(modelName, operation) {
  const tid = getTenantId();
  if (tid == null) {
    throw new Error(
      `[tenant] ${modelName}.${operation} dipanggil tanpa tenant context. ` +
      `Pastikan request lewat middleware authenticate/resolveTenant, atau gunakan rawPrisma secara eksplisit.`
    );
  }
  return tid;
}

function mergeWhere(where, tenantId) {
  if (!where) return { tenantId };
  return { ...where, tenantId };
}

// =============================================================================
// Recursive injector untuk nested writes.
//
// Prisma nested write pakai operasi: create, createMany, connectOrCreate, upsert,
// update, updateMany. Beberapa di antaranya bikin record baru (butuh tenantId),
// beberapa lain (connect, disconnect, delete, set) tidak perlu.
//
// Asumsi: semua relasi dari model tenant-scoped selalu ke model tenant-scoped
// juga (benar di schema ini). Jadi tenantId di-inject ke semua create/upsert
// nested tanpa perlu tahu nama model targetnya.
// =============================================================================

const RELATION_OPS = new Set([
  'create', 'createMany', 'connect', 'connectOrCreate',
  'disconnect', 'set', 'update', 'updateMany', 'upsert',
  'delete', 'deleteMany',
]);

function looksLikeRelationWrite(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const keys = Object.keys(val);
  if (keys.length === 0) return false;
  // Heuristik: kalau SEMUA top-level key adalah relation ops, ini relation write.
  // Menghindari false positive untuk objek data biasa yg kebetulan punya key 'create'
  // (harusnya tidak ada kolom bernama create di schema kita).
  return keys.every((k) => RELATION_OPS.has(k));
}

// Payload create/connectOrCreate.create/upsert.create: inject tenantId + recurse.
function prepareCreateData(data, tenantId) {
  if (data == null) return data;
  if (Array.isArray(data)) return data.map((d) => prepareCreateData(d, tenantId));
  if (typeof data !== 'object') return data;
  return { tenantId, ...processRelationFields(data, tenantId) };
}

// Payload update data: tidak inject tenantId di root (where clause yg cover),
// tapi tetap proses nested writes di dalamnya.
function prepareUpdateData(data, tenantId) {
  if (data == null || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map((d) => prepareUpdateData(d, tenantId));
  return processRelationFields(data, tenantId);
}

// Walk setiap field di data object, kalau nilainya adalah relation write → rewrite.
function processRelationFields(data, tenantId) {
  const result = {};
  for (const [key, val] of Object.entries(data)) {
    if (looksLikeRelationWrite(val)) {
      result[key] = rewriteRelationWrite(val, tenantId);
    } else {
      result[key] = val;
    }
  }
  return result;
}

function rewriteRelationWrite(val, tenantId) {
  const result = {};
  for (const [op, payload] of Object.entries(val)) {
    switch (op) {
      case 'create':
        result[op] = prepareCreateData(payload, tenantId);
        break;
      case 'createMany':
        if (payload && Array.isArray(payload.data)) {
          result[op] = {
            ...payload,
            data: payload.data.map((item) => ({ tenantId, ...processRelationFields(item || {}, tenantId) })),
          };
        } else {
          result[op] = payload;
        }
        break;
      case 'connectOrCreate':
        if (Array.isArray(payload)) {
          result[op] = payload.map((item) => ({
            ...item,
            create: prepareCreateData(item?.create, tenantId),
          }));
        } else if (payload && typeof payload === 'object') {
          result[op] = { ...payload, create: prepareCreateData(payload.create, tenantId) };
        } else {
          result[op] = payload;
        }
        break;
      case 'upsert':
        if (Array.isArray(payload)) {
          result[op] = payload.map((item) => ({
            ...item,
            create: prepareCreateData(item?.create, tenantId),
            update: prepareUpdateData(item?.update, tenantId),
          }));
        } else if (payload && typeof payload === 'object') {
          result[op] = {
            ...payload,
            create: prepareCreateData(payload.create, tenantId),
            update: prepareUpdateData(payload.update, tenantId),
          };
        } else {
          result[op] = payload;
        }
        break;
      case 'update':
        if (Array.isArray(payload)) {
          result[op] = payload.map((item) => ({ ...item, data: prepareUpdateData(item?.data, tenantId) }));
        } else if (payload && typeof payload === 'object') {
          result[op] = { ...payload, data: prepareUpdateData(payload.data, tenantId) };
        } else {
          result[op] = payload;
        }
        break;
      case 'updateMany':
        if (Array.isArray(payload)) {
          result[op] = payload.map((item) => ({ ...item, data: prepareUpdateData(item?.data, tenantId) }));
        } else if (payload && typeof payload === 'object') {
          result[op] = { ...payload, data: prepareUpdateData(payload.data, tenantId) };
        } else {
          result[op] = payload;
        }
        break;
      // connect, disconnect, set, delete, deleteMany → tidak butuh tenantId
      default:
        result[op] = payload;
    }
  }
  return result;
}

// Default export tetap tenantPrisma agar semua import existing tidak perlu diubah.
export const tenantPrisma = rawPrisma.$extends({
  name: 'tenant-scope',

  // Rewrite findUnique/findUniqueOrThrow → findFirst/findFirstOrThrow agar
  // tenantId ikut di-inject ke where.
  model: {
    $allModels: {
      async findUnique(args) {
        const ctx = Prisma.getExtensionContext(this);
        if (!TENANT_SCOPED_MODELS.has(ctx.$name)) {
          return ctx.$parent[ctx.$name.charAt(0).toLowerCase() + ctx.$name.slice(1)].findUnique(args);
        }
        return ctx.findFirst(args);
      },
      async findUniqueOrThrow(args) {
        const ctx = Prisma.getExtensionContext(this);
        if (!TENANT_SCOPED_MODELS.has(ctx.$name)) {
          return ctx.$parent[ctx.$name.charAt(0).toLowerCase() + ctx.$name.slice(1)].findUniqueOrThrow(args);
        }
        return ctx.findFirstOrThrow(args);
      },
    },
  },

  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!model || !TENANT_SCOPED_MODELS.has(model)) {
          return query(args);
        }

        if (INJECT_WHERE.has(operation)) {
          const tenantId = requireTenantId(model, operation);
          const nextArgs = { ...args, where: mergeWhere(args?.where, tenantId) };
          // Untuk update/updateMany, data bisa punya nested writes (create items dst.)
          if (args?.data && (operation === 'update' || operation === 'updateMany')) {
            nextArgs.data = prepareUpdateData(args.data, tenantId);
          }
          return query(nextArgs);
        }

        if (INJECT_DATA.has(operation)) {
          const tenantId = requireTenantId(model, operation);
          if (operation === 'createMany') {
            const payload = args?.data;
            const data = Array.isArray(payload)
              ? payload.map((item) => ({ tenantId, ...processRelationFields(item || {}, tenantId) }))
              : payload;
            return query({ ...args, data });
          }
          return query({ ...args, data: prepareCreateData(args?.data, tenantId) });
        }

        if (INJECT_BOTH.has(operation)) {
          const tenantId = requireTenantId(model, operation);
          return query({
            ...args,
            where: mergeWhere(args?.where, tenantId),
            create: prepareCreateData(args?.create, tenantId),
            update: prepareUpdateData(args?.update, tenantId),
          });
        }

        return query(args);
      },
    },
  },
});

export default tenantPrisma;
