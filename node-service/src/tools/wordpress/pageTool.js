import { wpApi } from './wpClient.js';

/**
 * WordPress Page Manager — CRUD for pages.
 */
export const pageTool = {
  name: 'wp_page_manager',
  description: 'Tạo, cập nhật, xóa, liệt kê Pages trên WordPress.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'update', 'delete', 'list', 'get'],
        description: 'Hành động: create/update/delete/list/get.',
      },
      page_id: { type: 'integer', description: 'ID trang (bắt buộc cho update/delete/get).' },
      title: { type: 'string', description: 'Tiêu đề trang.' },
      content: { type: 'string', description: 'Nội dung trang (HTML hoặc Markdown).' },
      status: {
        type: 'string',
        enum: ['draft', 'publish', 'pending'],
        description: 'Trạng thái. Mặc định: "draft".',
      },
      parent: { type: 'integer', description: 'Parent page ID.' },
      template: { type: 'string', description: 'Template slug.' },
      per_page: { type: 'integer', description: 'Số items mỗi trang (list).' },
    },
    required: ['action'],
  },

  requiresConfirmation(params) {
    return params.action === 'delete' || params.action === 'update';
  },

  async execute({ action, page_id, title, content, status = 'draft', parent, template, per_page = 20 }) {
    const body = {};
    if (title) body.title = title;
    if (content) body.content = content;
    if (status) body.status = status;
    if (parent) body.parent = parent;
    if (template) body.template = template;

    switch (action) {
      case 'create': {
        const res = await wpApi.post('/pages', body);
        return { success: true, page_id: res.data.id, title: res.data.title?.rendered, url: res.data.link, status: res.data.status };
      }
      case 'update': {
        if (!page_id) return { error: true, message: 'page_id is required.' };
        const res = await wpApi.post(`/pages/${page_id}`, body);
        return { success: true, page_id: res.data.id, title: res.data.title?.rendered, url: res.data.link };
      }
      case 'delete': {
        if (!page_id) return { error: true, message: 'page_id is required.' };
        await wpApi.delete(`/pages/${page_id}`, { params: { force: true } });
        return { success: true, message: `Page ${page_id} đã bị xóa.` };
      }
      case 'list': {
        const res = await wpApi.get('/pages', { params: { per_page, _fields: 'id,title,status,link,parent' } });
        return {
          pages: res.data.map(p => ({ id: p.id, title: p.title?.rendered, status: p.status, url: p.link, parent: p.parent })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }
      case 'get': {
        if (!page_id) return { error: true, message: 'page_id is required.' };
        const res = await wpApi.get(`/pages/${page_id}`);
        return { id: res.data.id, title: res.data.title?.rendered, content: res.data.content?.rendered, status: res.data.status, url: res.data.link };
      }
      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};
