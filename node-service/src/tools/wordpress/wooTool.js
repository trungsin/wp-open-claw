import { wooApi } from './wpClient.js';
import { config } from '../../config/index.js';

/** Returns true if WooCommerce credentials are configured. */
export function isWooEnabled() {
  return !!(config.wooKey && config.wooSecret);
}

/**
 * WooCommerce Product Tool.
 */
export const productTool = {
  name: 'woo_product_manager',
  description: 'Quản lý sản phẩm WooCommerce: tạo, cập nhật, xóa, liệt kê sản phẩm và categories.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'update', 'delete', 'list', 'get', 'list_categories', 'create_category', 'delete_category'],
        description: 'Hành động.',
      },
      product_id: { type: 'integer', description: 'ID sản phẩm.' },
      name: { type: 'string', description: 'Tên sản phẩm.' },
      regular_price: { type: 'string', description: 'Giá (VD: "250000").' },
      sku: { type: 'string', description: 'SKU.' },
      description: { type: 'string', description: 'Mô tả sản phẩm.' },
      short_description: { type: 'string', description: 'Mô tả ngắn.' },
      status: { type: 'string', enum: ['draft', 'publish', 'pending'], description: 'Trạng thái.' },
      stock_quantity: { type: 'integer', description: 'Số lượng tồn kho.' },
      categories: {
        type: 'array',
        items: { type: 'object', properties: { id: { type: 'integer' } } },
        description: 'Mảng category objects [{id: 1}].',
      },
      images: {
        type: 'array',
        items: { type: 'object', properties: { src: { type: 'string' } } },
        description: 'Mảng image objects [{src: "url"}].',
      },
      category_id: { type: 'integer', description: 'ID category (cho delete_category).' },
      category_name: { type: 'string', description: 'Tên category (cho create_category).' },
      per_page: { type: 'integer', description: 'Số items mỗi trang.', default: 20 },
    },
    required: ['action'],
  },

  requiresConfirmation(params) {
    return ['delete', 'update', 'delete_category'].includes(params.action);
  },

  async execute(params) {
    const { action, product_id, per_page = 20 } = params;

    switch (action) {
      case 'create': {
        const body = buildProductBody(params);
        const res = await wooApi.post('/products', body);
        return { success: true, product_id: res.data.id, name: res.data.name, status: res.data.status, permalink: res.data.permalink };
      }
      case 'update': {
        if (!product_id) return { error: true, message: 'product_id is required.' };
        const body = buildProductBody(params);
        const res = await wooApi.put(`/products/${product_id}`, body);
        return { success: true, product_id: res.data.id, name: res.data.name };
      }
      case 'delete': {
        if (!product_id) return { error: true, message: 'product_id is required.' };
        await wooApi.delete(`/products/${product_id}`, { params: { force: true } });
        return { success: true, message: `Product ${product_id} đã bị xóa.` };
      }
      case 'list': {
        const res = await wooApi.get('/products', { params: { per_page } });
        return {
          products: res.data.map(p => ({ id: p.id, name: p.name, status: p.status, price: p.price, stock: p.stock_quantity })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }
      case 'get': {
        if (!product_id) return { error: true, message: 'product_id is required.' };
        const res = await wooApi.get(`/products/${product_id}`);
        return { id: res.data.id, name: res.data.name, price: res.data.regular_price, status: res.data.status, stock: res.data.stock_quantity, permalink: res.data.permalink };
      }
      case 'list_categories': {
        const res = await wooApi.get('/products/categories', { params: { per_page: 100 } });
        return { categories: res.data.map(c => ({ id: c.id, name: c.name, slug: c.slug, count: c.count })) };
      }
      case 'create_category': {
        const res = await wooApi.post('/products/categories', { name: params.category_name });
        return { success: true, id: res.data.id, name: res.data.name, slug: res.data.slug };
      }
      case 'delete_category': {
        if (!params.category_id) return { error: true, message: 'category_id is required.' };
        await wooApi.delete(`/products/categories/${params.category_id}`, { params: { force: true } });
        return { success: true, message: `Category ${params.category_id} đã bị xóa.` };
      }
      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};

/**
 * WooCommerce Order Inspector.
 */
export const orderTool = {
  name: 'woo_order_inspector',
  description: 'Xem và quản lý đơn hàng WooCommerce: liệt kê, xem chi tiết, cập nhật trạng thái, thống kê doanh thu.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'get', 'update_status', 'stats'],
        description: 'Hành động.',
      },
      order_id: { type: 'integer', description: 'ID đơn hàng.' },
      status: {
        type: 'string',
        enum: ['pending', 'processing', 'on-hold', 'completed', 'cancelled', 'refunded', 'failed'],
        description: 'Trạng thái đơn hàng.',
      },
      per_page: { type: 'integer', default: 20 },
    },
    required: ['action'],
  },

  requiresConfirmation(params) {
    return params.action === 'update_status';
  },

  async execute({ action, order_id, status, per_page = 20 }) {
    switch (action) {
      case 'list': {
        const params = { per_page };
        if (status) params.status = status;
        const res = await wooApi.get('/orders', { params });
        return {
          orders: res.data.map(o => ({ id: o.id, status: o.status, total: o.total, currency: o.currency, date: o.date_created, customer: o.billing?.email })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }
      case 'get': {
        if (!order_id) return { error: true, message: 'order_id is required.' };
        const res = await wooApi.get(`/orders/${order_id}`);
        const o = res.data;
        return { id: o.id, status: o.status, total: o.total, currency: o.currency, items: o.line_items?.map(i => ({ name: i.name, qty: i.quantity, total: i.total })), billing: o.billing };
      }
      case 'update_status': {
        if (!order_id || !status) return { error: true, message: 'order_id and status are required.' };
        const res = await wooApi.put(`/orders/${order_id}`, { status });
        return { success: true, order_id: res.data.id, status: res.data.status };
      }
      case 'stats': {
        const [completed, processing, pending] = await Promise.all([
          wooApi.get('/orders', { params: { status: 'completed', per_page: 1 } }),
          wooApi.get('/orders', { params: { status: 'processing', per_page: 1 } }),
          wooApi.get('/orders', { params: { status: 'pending', per_page: 1 } }),
        ]);
        return {
          completed: parseInt(completed.headers['x-wp-total'] || 0, 10),
          processing: parseInt(processing.headers['x-wp-total'] || 0, 10),
          pending: parseInt(pending.headers['x-wp-total'] || 0, 10),
        };
      }
      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};

/**
 * WooCommerce Customer Inspector.
 */
export const customerTool = {
  name: 'woo_customer_inspector',
  description: 'Xem thông tin khách hàng WooCommerce: liệt kê, tìm kiếm, xem chi tiết.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'get', 'search'],
        description: 'Hành động.',
      },
      customer_id: { type: 'integer', description: 'Customer ID.' },
      email: { type: 'string', description: 'Tìm theo email.' },
      per_page: { type: 'integer', default: 20 },
    },
    required: ['action'],
  },

  requiresConfirmation() { return false; },

  async execute({ action, customer_id, email, per_page = 20 }) {
    switch (action) {
      case 'list': {
        const res = await wooApi.get('/customers', { params: { per_page } });
        return {
          customers: res.data.map(c => ({ id: c.id, name: `${c.first_name} ${c.last_name}`, email: c.email, orders: c.orders_count, total_spent: c.total_spent })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }
      case 'get': {
        if (!customer_id) return { error: true, message: 'customer_id is required.' };
        const res = await wooApi.get(`/customers/${customer_id}`);
        const c = res.data;
        return { id: c.id, name: `${c.first_name} ${c.last_name}`, email: c.email, orders: c.orders_count, total_spent: c.total_spent, billing: c.billing };
      }
      case 'search': {
        const params = { per_page };
        if (email) params.email = email;
        const res = await wooApi.get('/customers', { params });
        return { customers: res.data.map(c => ({ id: c.id, name: `${c.first_name} ${c.last_name}`, email: c.email })) };
      }
      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};

function buildProductBody(params) {
  const body = {};
  if (params.name) body.name = params.name;
  if (params.regular_price !== undefined) body.regular_price = String(params.regular_price);
  if (params.sku) body.sku = params.sku;
  if (params.description) body.description = params.description;
  if (params.short_description) body.short_description = params.short_description;
  if (params.status) body.status = params.status;
  if (params.stock_quantity !== undefined) { body.manage_stock = true; body.stock_quantity = params.stock_quantity; }
  if (params.categories) body.categories = params.categories;
  if (params.images) body.images = params.images;
  return body;
}
