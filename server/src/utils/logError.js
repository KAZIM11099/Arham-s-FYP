function logError(message, error) {
  if (process.env.NODE_ENV === 'production') {
    console.error(message);
    return;
  }

  console.error(`${message}:`, error?.stack || error?.message || error);
}

module.exports = logError;
