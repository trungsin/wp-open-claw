import { wpApi } from './wpClient.js';

/**
 * WordPress System Inspector — reads site info, categories, tags, plugins.
 */
export const systemTool = {
  name: 'wp_system_inspector',
  description: 'Xem thông tin site, danh sách categories, tags, post types. Luôn dùng tool này trước khi tạo bài viết để lấy Category IDs.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['site_info', 'list_categories', 'list_tags', 'list_posts', 'list_pages'],
        description: 'Hành động cần thực hiện.',
      },
      per_page: { type: 'integer', description: 'Số items mỗi trang (mặc định 20).', default: 20 },
      page: { type: 'integer', description: 'Trang (mặc định 1).', default: 1 },
      search: { type: 'string', description: 'Tìm kiếm theo từ khóa.' },
    },
    required: ['action'],
  },

  requiresConfirmation() { return false; },

  async execute({ action, per_page = 20, page = 1, search }) {
    const params = { per_page, page };
    if (search) params.search = search;

    switch (action) {
      case 'site_info': {
        const [siteRes, categoriesRes, tagsRes] = await Promise.all([
          wpApi.get('/../').catch(() => ({ data: {} })),
          wpApi.get('/categories', { params: { per_page: 100 } }),
          wpApi.get('/tags', { params: { per_page: 50 } }),
        ]);
        return {
          categories: categoriesRes.data.map(c => ({ id: c.id, name: c.name, slug: c.slug, count: c.count })),
          tags: tagsRes.data.map(t => ({ id: t.id, name: t.name, slug: t.slug, count: t.count })),
          total_categories: categoriesRes.data.length,
          total_tags: tagsRes.data.length,
        };
      }

      case 'list_categories': {
        const res = await wpApi.get('/categories', { params });
        return {
          categories: res.data.map(c => ({ id: c.id, name: c.name, slug: c.slug, count: c.count, parent: c.parent })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }

      case 'list_tags': {
        const res = await wpApi.get('/tags', { params });
        return {
          tags: res.data.map(t => ({ id: t.id, name: t.name, slug: t.slug, count: t.count })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }

      case 'list_posts': {
        const res = await wpApi.get('/posts', { params: { ...params, _fields: 'id,title,status,date,link,categories,tags' } });
        return {
          posts: res.data.map(p => ({
            id: p.id,
            title: p.title?.rendered,
            status: p.status,
            date: p.date,
            url: p.link,
          })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }

      case 'list_pages': {
        const res = await wpApi.get('/pages', { params: { ...params, _fields: 'id,title,status,date,link,parent' } });
        return {
          pages: res.data.map(p => ({
            id: p.id,
            title: p.title?.rendered,
            status: p.status,
            date: p.date,
            url: p.link,
            parent: p.parent,
          })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }

      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};
