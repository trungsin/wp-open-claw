import { wpApi } from './wpClient.js';

/**
 * WordPress User Inspector — read-only user info.
 */
export const userTool = {
  name: 'wp_user_inspector',
  description: 'Xem danh sách users, chi tiết user, thống kê theo role.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'get', 'stats'],
        description: '"list" liệt kê, "get" xem chi tiết, "stats" thống kê theo role.',
      },
      user_id: { type: 'integer', description: 'User ID (cho action "get").' },
      role: { type: 'string', description: 'Lọc theo role (administrator, editor, author, subscriber...).' },
      per_page: { type: 'integer', description: 'Số users mỗi trang.', default: 20 },
    },
    required: ['action'],
  },

  requiresConfirmation() { return false; },

  async execute({ action, user_id, role, per_page = 20 }) {
    switch (action) {
      case 'list': {
        const params = { per_page, _fields: 'id,name,email,roles,registered_date' };
        if (role) params.roles = role;
        const res = await wpApi.get('/users', { params });
        return {
          users: res.data.map(u => ({ id: u.id, name: u.name, email: u.email, roles: u.roles, registered: u.registered_date })),
          total: parseInt(res.headers['x-wp-total'] || res.data.length, 10),
        };
      }
      case 'get': {
        if (!user_id) return { error: true, message: 'user_id is required.' };
        const res = await wpApi.get(`/users/${user_id}`);
        return { id: res.data.id, name: res.data.name, email: res.data.email, roles: res.data.roles, registered: res.data.registered_date, description: res.data.description };
      }
      case 'stats': {
        const roles = ['administrator', 'editor', 'author', 'contributor', 'subscriber'];
        const stats = {};
        await Promise.all(roles.map(async r => {
          const res = await wpApi.get('/users', { params: { roles: r, per_page: 1 } });
          stats[r] = parseInt(res.headers['x-wp-total'] || 0, 10);
        }));
        return { role_counts: stats, total: Object.values(stats).reduce((a, b) => a + b, 0) };
      }
      default:
        return { error: true, message: `Unknown action: ${action}` };
    }
  },
};
