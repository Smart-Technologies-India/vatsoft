import { Server as SocketIOServer } from "socket.io";

declare global {
  var io: SocketIOServer | undefined;
  var progressSessions: Map<string, {
    total: number;
    processed: number;
    percent: number;
    statusText: string;
    startTime: number;
  }> | undefined;
}

export {};
