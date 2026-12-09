// In-memory progress storage
const progressMap = new Map<string, {
  total: number;
  processed: number;
  percent: number;
  statusText: string;
}>();

export const updateProgress = (sessionId: string, progressData: {
  total: number;
  processed: number;
  percent: number;
  statusText: string;
}) => {
  progressMap.set(sessionId, progressData);
};

export const getProgress = (sessionId: string) => {
  return progressMap.get(sessionId) || null;
};

export const removeProgress = (sessionId: string) => {
  progressMap.delete(sessionId);
};

// Auto-cleanup progress after 1 hour
export const autoCleanupProgress = (sessionId: string) => {
  setTimeout(() => {
    removeProgress(sessionId);
  }, 60 * 60 * 1000); // 1 hour
};

