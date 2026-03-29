import { wpApi, uploadMediaFromUrl } from './wpClient.js';

/**
 * WordPress Content Tool — create and update posts via REST API.
 */
export const contentTool = {
  name: 'wp_content_manager',
  description: 'Tạo hoặc cập nhật bài viết trên WordPress. Khi tạo mới cần: post_title, post_content (tối thiểu 1000 ký tự), seo_keyword, thumbnail_url.',

  schema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'update'],
        description: '"create" tạo mới, "update" cập nhật.',
      },
      post_title: { type: 'string', description: 'Tiêu đề bài viết.' },
      post_content: { type: 'string', description: 'Nội dung bài viết (Markdown hoặc HTML).' },
      post_status: {
        type: 'string',
        enum: ['draft', 'publish', 'pending'],
        description: 'Trạng thái. Mặc định: "draft".',
      },
      post_category: {
        type: 'array',
        items: { type: 'integer' },
        description: 'Mảng Category IDs.',
      },
      post_id: { type: 'integer', description: 'ID bài viết (bắt buộc khi update).' },
      tags_input: {
        type: 'array',
        items: { type: 'string' },
        description: 'Mảng tên tags.',
      },
      seo_keyword: { type: 'string', description: 'Từ khóa SEO chính.' },
      thumbnail_url: { type: 'string', description: 'URL ảnh thumbnail.' },
    },
    required: ['action'],
  },

  requiresConfirmation(params) {
    return params.action === 'update';
  },

  async execute(params) {
    const { action, post_id, post_title, post_content, post_status = 'draft',
      post_category, tags_input, seo_keyword, thumbnail_url } = params;

    // Resolve tag IDs
    let tagIds = [];
    if (tags_input?.length > 0) {
      tagIds = await resolveTagIds(tags_input);
    }

    const body = {
      title: post_title,
      content: post_content,
      status: post_status,
      categories: post_category || [],
      tags: tagIds,
    };

    // Upload thumbnail
    if (thumbnail_url) {
      try {
        const filename = thumbnail_url.split('/').pop()?.split('?')[0] || 'thumbnail.jpg';
        const media = await uploadMediaFromUrl(thumbnail_url, filename);
        body.featured_media = media.id;
      } catch {
        // Non-fatal — continue without thumbnail
      }
    }

    let response;
    if (action === 'create') {
      response = await wpApi.post('/posts', body);
    } else {
      if (!post_id) return { error: true, message: 'post_id is required for update.' };
      response = await wpApi.post(`/posts/${post_id}`, body);
    }

    const post = response.data;

    // Store SEO keyword as post meta (if Yoast is active, it reads _yoast_wpseo_focuskw)
    if (seo_keyword && post.id) {
      try {
        await wpApi.post(`/posts/${post.id}`, {
          meta: { _yoast_wpseo_focuskw: seo_keyword },
        });
      } catch {
        // Ignore — Yoast may not be installed
      }
    }

    return {
      success: true,
      post_id: post.id,
      title: post.title?.rendered || post_title,
      status: post.status,
      url: post.link,
      message: `Bài viết đã được ${action === 'create' ? 'tạo' : 'cập nhật'} thành công.`,
    };
  },
};

async function resolveTagIds(tagNames) {
  const ids = [];
  for (const name of tagNames) {
    try {
      // Try to find existing tag
      const search = await wpApi.get('/tags', { params: { search: name, per_page: 1 } });
      if (search.data.length > 0) {
        ids.push(search.data[0].id);
      } else {
        // Create new tag
        const created = await wpApi.post('/tags', { name });
        ids.push(created.data.id);
      }
    } catch {
      // Skip failed tags
    }
  }
  return ids;
}
