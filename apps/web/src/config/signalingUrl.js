/**
 * Where is the signalling server?  Resolution order:
 *   1. VITE_SIGNALING_URL (explicit override, always wins)
 *   2. GitHub Codespaces / forwarded port: https://<name>-5173.app.github.dev  ->  https://<name>-3001.app.github.dev
 *   3. Same host as the page, port 3001 (works for localhost AND for http://192.168.x.x:5173 on a LAN)
 * "localhost" is only correct when the browser runs on the same machine as the server, which is not
 * the case in Codespaces or when a second device opens the page.
 */
export function resolveSignalingUrl(env = {}, loc = {}, serverPort = 3001) {
  if (env.VITE_SIGNALING_URL) return String(env.VITE_SIGNALING_URL).replace(/\/+$/, '');
  const protocol = loc.protocol || 'http:';
  const hostname = loc.hostname || 'localhost';
  const forwarded = /^(.+)-\d+\.(app\.github\.dev|githubpreview\.dev)$/.exec(hostname);
  if (forwarded) return `${protocol}//${forwarded[1]}-${serverPort}.${forwarded[2]}`;
  return `${protocol}//${hostname}:${serverPort}`;
}
