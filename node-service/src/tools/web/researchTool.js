import axios from 'axios';
import { config } from '../../config/index.js';

/**
 * Web Research Tool — DuckDuckGo (free) or Google CSE.
 */
export const researchTool = {
  name: 'web_research_tool',
  description: 'Tìm kiếm thông tin trên web. Dùng DuckDuckGo (miễn phí) hoặc Google CSE.',

  schema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Từ khóa tìm kiếm.' },
      num_results: { type: 'integer', description: 'Số kết quả trả về (mặc định 5).', default: 5 },
    },
    required: ['query'],
  },

  requiresConfirmation() { return false; },

  async execute({ query, num_results = 5 }) {
    // Use Google CSE if configured, fallback to DuckDuckGo
    if (config.googleCseApiKey && config.googleCseId) {
      return searchGoogle(query, num_results);
    }
    return searchDuckDuckGo(query, num_results);
  },
};

async function searchDuckDuckGo(query, numResults) {
  const res = await axios.get('https://api.duckduckgo.com/', {
    params: { q: query, format: 'json', no_html: 1, skip_disambig: 1 },
    timeout: 10000,
  });

  const results = [];
  const data = res.data;

  if (data.AbstractText) {
    results.push({ title: data.Heading, snippet: data.AbstractText, url: data.AbstractURL });
  }

  for (const item of (data.RelatedTopics || []).slice(0, numResults - results.length)) {
    if (item.Text && item.FirstURL) {
      results.push({ title: item.Text.substring(0, 80), snippet: item.Text, url: item.FirstURL });
    }
  }

  return { query, results: results.slice(0, numResults), source: 'DuckDuckGo' };
}

async function searchGoogle(query, numResults) {
  const res = await axios.get('https://www.googleapis.com/customsearch/v1', {
    params: { key: config.googleCseApiKey, cx: config.googleCseId, q: query, num: numResults },
    timeout: 10000,
  });

  const results = (res.data.items || []).map(item => ({
    title: item.title,
    snippet: item.snippet,
    url: item.link,
  }));

  return { query, results, source: 'Google CSE' };
}
