export function requestLogger(req, res, next) {
  const startedAt = Date.now();
  const timestamp = new Date(startedAt).toISOString();
  const { method, originalUrl } = req;

  console.log(`[${timestamp}] [API] --> ${method} ${originalUrl}`);

  res.on("finish", () => {
    const durationMs = Date.now() - startedAt;
    const finishedAt = new Date().toISOString();
    console.log(
      `[${finishedAt}] [API] <-- ${method} ${originalUrl} ${res.statusCode} (${durationMs}ms)`
    );
  });

  next();
}
