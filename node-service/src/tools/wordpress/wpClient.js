import axios from 'axios';
import { config } from '../../config/index.js';

/**
 * WordPress REST API client.
 * Uses Application Passwords for authentication.
 */

const wpAuth = Buffer.from(`${config.wpUsername}:${config.wpAppPassword}`).toString('base64');

export const wpApi = axios.create({
  baseURL: config.wpUrl.replace(/\/$/, '') + '/wp-json/wp/v2',
  headers: {
    'Authorization': `Basic ${wpAuth}`,
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

export const wooApi = axios.create({
  baseURL: config.wpUrl.replace(/\/$/, '') + '/wp-json/wc/v3',
  auth: {
    username: config.wooKey,
    password: config.wooSecret,
  },
  timeout: 30000,
});

/** Upload media from a URL by fetching it first then posting to WP. */
export async function uploadMediaFromUrl(imageUrl, filename) {
  const imageResponse = await axios.get(imageUrl, { responseType: 'arraybuffer', timeout: 30000 });
  const contentType = imageResponse.headers['content-type'] || 'image/jpeg';

  const upload = await wpApi.post('/media', imageResponse.data, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });

  return upload.data;
}
