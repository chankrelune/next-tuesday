export function running(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') {
      return false;
    } else if (error.code === 'EPERM') {
      return true;
    } else {
      throw error;
    }
  }
}
