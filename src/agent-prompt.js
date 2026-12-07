import { APP_NAME } from './brand.js';
import { getLocale, t, tf } from './i18n/index.js';

const chromeCli = 'npx --yes --package=chrome-devtools-mcp@1.15.0 chrome-devtools';

export function buildAgentPrompt({ siteUrl, pageUrl, tool, sessionId }) {
  const webMcpTool = tool?.slug.replaceAll('-', '_');
  const zh = getLocale() === 'zh';
  // In English these tf() calls just substitute the placeholders, so the prompt is byte
  // identical to before; in Chinese every segment comes from the zh dictionary.
  const seg = (key, vars = {}) => zh ? tf(key, vars) : tf(key, vars);
  const start = tool
    ? tf('Help me use {app}’s {tool} at {url}. Its WebMCP tool is {mcp}. If my task is missing inputs, ask only for what you need.', { app: APP_NAME, tool: zh ? t(tool.name) : tool.name, url: pageUrl, mcp: webMcpTool })
    : tf('Use {app} at {url} for the task I describe. If I paste this by itself, try the JSON Formatter with {"b":2,"a":1}, turn on alphabetical sorting, and show the result in the editor.', { app: APP_NAME, url: siteUrl });

  return [
    start,
    seg('Use your existing browser controls first. Open the appropriate tool page and call its WebMCP tool when available. On the dashboard, find_tools can locate a tool and open_tool can open its workspace. If your browser exposes only the page controls, operate the page directly.'),
    seg('If you have shell access on my device and no usable browser controls, you can start a visible, temporary Chrome session with WebMCP enabled using this command:\n{cli} start --sessionId={sessionId} --isolated --no-headless --chromeArg=--enable-features=WebMCP --categoryExperimentalWebmcp --no-usage-statistics --no-performance-crux --idleTimeout=30m', { cli: chromeCli, sessionId }),
    seg('Use the same CLI prefix ({cli}) and --sessionId={sessionId} on every call. Use new_page to open the workspace, list_pages if you need the page ID, list_webmcp_tools <pageId> to inspect the input schema, and execute_webmcp_tool <pageId> <toolName> --input \'<JSON object>\' to run it. Follow the normal permission prompts in this harness and leave the browser open so I can review the result.', { cli: chromeCli, sessionId }),
    seg('For files or credentials, ask me to use the controls in the workspace. Leave sensitive inputs and outputs there. If you cannot run a browser here, give me the exact tool link and the steps to finish it in the browser.'),
  ].join('\n\n');
}
