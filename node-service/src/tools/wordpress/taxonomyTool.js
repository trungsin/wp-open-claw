import { wpApi } from './wpClient.js';

/**
 * WordPress Taxonomy Manager — CRUD for categories and tags.
 */
export const taxonomyTool = {
  name: 'wp_taxonomy_manager',
  description: 'Tạo, cập nhật, xóa categories và tags trên WordPress.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create_category', 'update_category', 'delete_category',
               'create_tag', 'update_tag', 'delete_tag'],
        description: 'Hành động cần thực hiện.',
      },
      name: { type: 'string', description: 'Tên category/tag.' },
      slug: { type: 'string', description: 'Slug (tự động tạo nếu không cung cấp).' },
      description: { type: 'string', description: 'Mô tả.' },
      parent: { type: 'integer', description: 'Parent category ID (cho categories).' },
      id: { type: 'integer', description: 'ID của category/tag cần cập nhật hoặc xóa.' },
    },
    required: ['action'],
  },

  requiresConfirmation(params) {
    return params.action.startsWith('delete_');
  },

  async execute({ action, name, slug, description, parent, id }) {
    const body = {};
    if (name) body.name = name;
    if (slug) body.slug = slug;
    if (description) body.description = description;
    if (parent) body.parent = parent;

    switch (action) {
      case 'create_category': {
        const res = await wpApi.post('/categories', body);
        return { success: true, id: res.data.id, name: res.data.name, slug: res.data.slug };
      }
      case 'update_category': {
        if (!id) return { error: true, message: 'id is required for update.' };
        const res = await wpApi.post(`/categories/${id}`, body);
        return { success: true, id: res.data.id, name: res.data.name };
      }
      case 'delete_category': {
        if (!id) return { error: true, message: 'id is required for delete.' };
        await wpApi.delete(`/categories/${id}`, { params: { force: true } });
        return { success: true, message: `Category ${id} đã bị xóa.` };
      }
      case 'create_tag': {
        const res = await wpApi.post('/tags', body);
        return { success: true, id: res.data.id, name: res.data.name, slug: res.data.slug };
      }
      case 'update_tag': {
        if (!id) return { error: true, message: 'id is required for update.' };
        const res = await wpApi.post(`/tags/${id}`, body);
        return { success: true, id: res.data.id, name: res.data.name };
      }
      case 'delete_tag': {
        if (!id) return { error: true, message: 'id is required for delete.' };
        await wpApi.delete(`/tags/${id}`, { params: { force: true } });
        return { success: true, message: `Tag ${id} đã bị xóa.` };
      }
      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};
