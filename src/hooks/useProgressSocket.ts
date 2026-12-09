import { useEffect, useRef, useState } from "react";

export const useProgressSocket = (sessionId: string | null) => {
  const [progress, setProgress] = useState({
    total: 0,
    processed: 0,
    percent: 0,
    statusText: "Waiting...",
  });
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (!sessionId) return;

    // Poll for progress updates
    const pollProgress = async () => {
      try {
        const response = await fetch(`/api/progress/${sessionId}`);
        if (response.ok) {
          const data = await response.json();
          if (data) {
            setProgress(data);
          }
        }
      } catch (error) {
        console.error("Failed to fetch progress:", error);
      }
    };

    // Initial poll
    pollProgress();

    // Set up polling interval - faster polling for real-time feel
    pollingIntervalRef.current = setInterval(pollProgress, 300); // Poll every 300ms instead of 500ms

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
      }
    };
  }, [sessionId]);

  return { progress };
};
