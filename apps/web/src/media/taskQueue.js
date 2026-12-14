/** Tiny concurrency-limited task queue (thumbnail/metadata work must not overwhelm a phone). */
export function createTaskQueue(concurrency = 2) {
  const pending = [];
  let running = 0;
  const pump = () => {
    while (running < concurrency && pending.length) {
      const task = pending.shift();
      running += 1;
      Promise.resolve().then(task.run).then(task.resolve, task.reject).finally(() => { running -= 1; pump(); });
    }
  };
  return {
    add(run) { return new Promise((resolve, reject) => { pending.push({ run, resolve, reject }); pump(); }); },
    clear() { pending.length = 0; },
    get size() { return pending.length + running; }
  };
}
