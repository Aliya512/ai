const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const publicDirectory = path.join(__dirname, 'public');
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(data));
}

async function readRequestBody(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 10_000) {
      const error = new Error('Request body is too large.');
      error.statusCode = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body || '{}');
  } catch {
    const error = new Error('Request body must be valid JSON.');
    error.statusCode = 400;
    throw error;
  }
}

function createServer({ dataFile = path.join(__dirname, 'data', 'tasks.json') } = {}) {
  let mutationQueue = Promise.resolve();

  async function getTasks() {
    try {
      const contents = await fs.readFile(dataFile, 'utf8');
      return JSON.parse(contents);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  function withTaskLock(operation) {
    const result = mutationQueue.then(operation);
    mutationQueue = result.catch(() => {});
    return result;
  }

  async function saveTasks(tasks) {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    const temporaryFile = `${dataFile}.${randomUUID()}.tmp`;
    await fs.writeFile(temporaryFile, JSON.stringify(tasks, null, 2));
    await fs.rename(temporaryFile, dataFile);
  }

  return http.createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'");

    const url = new URL(request.url, 'http://localhost');
    const taskMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);

    try {
      if (url.pathname === '/api/tasks' && request.method === 'GET') {
        return sendJson(response, 200, await getTasks());
      }

      if (url.pathname === '/api/tasks' && request.method === 'POST') {
        const body = await readRequestBody(request);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(response, 400, { error: 'Request body must be a JSON object.' });
        }
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title || title.length > 140) {
          return sendJson(response, 400, { error: 'Task title must be between 1 and 140 characters.' });
        }

        const task = await withTaskLock(async () => {
          const tasks = await getTasks();
          const now = new Date().toISOString();
          const newTask = { id: randomUUID(), title, completed: false, createdAt: now, updatedAt: now };
          await saveTasks([newTask, ...tasks]);
          return newTask;
        });
        return sendJson(response, 201, task);
      }

      if (taskMatch && request.method === 'PATCH') {
        const body = await readRequestBody(request);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          return sendJson(response, 400, { error: 'Request body must be a JSON object.' });
        }
        const hasTitle = Object.hasOwn(body, 'title');
        const hasCompleted = Object.hasOwn(body, 'completed');
        const title = hasTitle && typeof body.title === 'string' ? body.title.trim() : undefined;
        if ((!hasTitle && !hasCompleted) || (hasTitle && (!title || title.length > 140)) || (hasCompleted && typeof body.completed !== 'boolean')) {
          return sendJson(response, 400, { error: 'Provide a valid title or completed value.' });
        }

        const task = await withTaskLock(async () => {
          const tasks = await getTasks();
          const index = tasks.findIndex((item) => item.id === taskMatch[1]);
          if (index === -1) return null;
          const updatedTask = {
            ...tasks[index],
            ...(hasTitle ? { title } : {}),
            ...(hasCompleted ? { completed: body.completed } : {}),
            updatedAt: new Date().toISOString(),
          };
          tasks[index] = updatedTask;
          await saveTasks(tasks);
          return updatedTask;
        });
        return task
          ? sendJson(response, 200, task)
          : sendJson(response, 404, { error: 'Task not found.' });
      }

      if (taskMatch && request.method === 'DELETE') {
        const deleted = await withTaskLock(async () => {
          const tasks = await getTasks();
          const remainingTasks = tasks.filter((item) => item.id !== taskMatch[1]);
          if (remainingTasks.length === tasks.length) return false;
          await saveTasks(remainingTasks);
          return true;
        });
        return deleted
          ? sendJson(response, 200, { deleted: true })
          : sendJson(response, 404, { error: 'Task not found.' });
      }

      if (request.method === 'GET') {
        const publicFiles = {
          '/': 'index.html',
          '/app.js': 'app.js',
          '/styles.css': 'styles.css',
        };
        const filename = publicFiles[url.pathname];
        if (filename) {
          const content = await fs.readFile(path.join(publicDirectory, filename));
          response.writeHead(200, {
            'Cache-Control': 'no-cache',
            'Content-Type': mimeTypes[path.extname(filename)],
          });
          return response.end(content);
        }
      }

      return sendJson(response, 404, { error: 'Not found.' });
    } catch (error) {
      if (error.statusCode) {
        return sendJson(response, error.statusCode, { error: error.message });
      }
      console.error(error);
      return sendJson(response, 500, { error: 'Something went wrong.' });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, () => {
    console.log(`Daymark is running at http://localhost:${port}`);
  });
}

module.exports = { createServer };
