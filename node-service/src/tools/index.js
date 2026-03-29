import { ToolManager } from './manager.js';
import { contentTool } from './wordpress/contentTool.js';
import { systemTool } from './wordpress/systemTool.js';
import { taxonomyTool } from './wordpress/taxonomyTool.js';
import { pageTool } from './wordpress/pageTool.js';
import { userTool } from './wordpress/userTool.js';
import { productTool, orderTool, customerTool, isWooEnabled } from './wordpress/wooTool.js';
import { researchTool } from './web/researchTool.js';

export function createToolManager() {
  const manager = new ToolManager();

  // Core WordPress tools
  manager.register(contentTool);
  manager.register(systemTool);
  manager.register(taxonomyTool);
  manager.register(pageTool);
  manager.register(userTool);

  // Web tools
  manager.register(researchTool);

  // WooCommerce tools (only if credentials configured)
  if (isWooEnabled()) {
    manager.register(productTool);
    manager.register(orderTool);
    manager.register(customerTool);
  }

  return manager;
}
