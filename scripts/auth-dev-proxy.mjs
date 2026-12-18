import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { request as httpRequest } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const pfxPath = process.env.PHARMASSIST_DEV_PROXY_PFX
  ? resolve(process.env.PHARMASSIST_DEV_PROXY_PFX)
  : resolve(ROOT, 'dev-certs/localhost.pfx');
const pfxPassword = process.env.PHARMASSIST_DEV_PROXY_PFX_PASSWORD;
const port = Number(process.env.PHARMASSIST_DEV_PROXY_PORT ?? '8443');
const frontend = new URL(process.env.PHARMASSIST_DEV_PROXY_FRONTEND ?? 'http://127.0.0.1:8081');
const backend = new URL(process.env.PHARMASSIST_DEV_PROXY_BACKEND ?? 'http://127.0.0.1:8080');

function assertLoopback(url, name) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error(`${name} target must be a loopback address.`);
  }
}

if (!existsSync(pfxPath)) {
  throw new Error(
    `HTTPS certificate not found at ${pfxPath}. See docs/local-auth-proxy.md for setup.`,
  );
}
assertLoopback(frontend, 'Frontend');
assertLoopback(backend, 'Backend');

const tlsOptions = {
  pfx: readFileSync(pfxPath),
  ...(pfxPassword ? { passphrase: pfxPassword } : {}),
};

function backendPath(pathname) {
  return pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/actuator' ||
    pathname.startsWith('/actuator/');
}

function proxyRequest(req, res, target) {
  const upstream = httpRequest(
    {
      hostname: target.hostname.replace(/^\[|\]$/g, ''),
      port: target.port,
      method: req.method,
      path: req.url,
      headers: {
        ...req.headers,
        host: req.headers.host,
      },
    },
    (upstreamResponse) => {
      res.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(res);
    },
  );

  upstream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Local development upstream is unavailable.');
  });

  req.pipe(upstream);
}

const server = createServer(tlsOptions, (req, res) => {
  const target = backendPath(new URL(req.url ?? '/', 'https://localhost').pathname)
    ? backend
    : frontend;
  proxyRequest(req, res, target);
});

server.on('upgrade', (req, socket, head) => {
  const upstreamUrl = new URL(req.url ?? '/', frontend);
  const upstream = httpRequest({
    hostname: frontend.hostname,
    port: frontend.port,
    method: req.method,
    path: `${upstreamUrl.pathname}${upstreamUrl.search}`,
    headers: {
      ...req.headers,
      host: req.headers.host,
    },
  });

  upstream.on('upgrade', (response, upstreamSocket, upstreamHead) => {
    const statusLine = `HTTP/${response.httpVersion} ${response.statusCode} ${response.statusMessage}\r\n`;
    const responseHeaders = Object.entries(response.headers)
      .flatMap(([name, value]) =>
        (Array.isArray(value) ? value : [value]).map(
          (headerValue) => `${name}: ${headerValue}\r\n`,
        ),
      )
      .join('');
    socket.write(`${statusLine}${responseHeaders}\r\n`);
    if (upstreamHead.length > 0) {
      socket.write(upstreamHead);
    }
    if (head.length > 0) {
      upstreamSocket.write(head);
    }
    upstreamSocket.pipe(socket);
    socket.pipe(upstreamSocket);
  });

  upstream.on('error', () => socket.destroy());
  upstream.end();
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Local HTTPS auth proxy: https://localhost:${port}`);
  console.log(`Backend routes: ${backend.origin}/api and /actuator`);
  console.log(`Frontend routes: ${frontend.origin}`);
});
