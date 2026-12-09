import next from "next";
import express from "express";
import cron from "node-cron";
import { Server } from "socket.io";
import http from "http";
import { postReq } from "./payment/ccavrequest.js";
import { postRes, sendReturnFiledSms } from "./payment/ccavresponse.js";
import { orderstatus } from "./payment/orderstatus.js";
import { payamount } from "./payment/payamount.js";
import { notification } from "./payment/notification.js";
import { webhookOrderReconciliationStatus } from "./payment/webhookorderreconciliationstatus.js";

const port = parseInt(process.env.PORT || "3001", 10);
const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// Store active progress sessions
export const progressSessions = new Map();

app.prepare().then(() => {
  const expressServer = express();
  const httpServer = http.createServer(expressServer);
  
  // Initialize Socket.IO
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  // Make io available globally
  global.io = io;

  const jsonParser = express.json();
  const urlEncodedParser = express.urlencoded({ extended: false });

  // Socket.IO connection handling
  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    socket.on("start-progress", (data) => {
      const sessionId = data.sessionId;
      progressSessions.set(sessionId, {
        total: 0,
        processed: 0,
        percent: 0,
        statusText: "Initializing...",
        startTime: Date.now(),
      });
      socket.join(`progress-${sessionId}`);
    });

    socket.on("disconnect", () => {
      console.log("Client disconnected:", socket.id);
    });
  });

  expressServer.post(
    "/webhookorderreconciliationstatus",
    urlEncodedParser,
    async function (request, response) {
      await webhookOrderReconciliationStatus(request, response);
    },
  );

  expressServer.get("/webhookorderreconciliationstatus", async function (_request, response) {
    response.status(405).json({
      success: false,
      message: "Method not allowed. Use POST with encResp.",
    });
  });

  
  expressServer.get("/orderstatus", async function (request, response) {
    await orderstatus(request, response);
  });

  expressServer.get("/payamount", async function (request, response) {
    try {
      await payamount(request, response);
    } catch (error) {
      console.error("Unable to initialize payment session:", error);
      response.status(500).send("Unable to initialize payment session.");
    }
  });

  expressServer.post("/ccavRequestHandler", jsonParser, function (request, response) {
    postReq(request, response);
  });

  expressServer.post("/ccavResponseHandler", jsonParser, function (request, response) {
    postRes(request, response);
  });

  expressServer.post("/sendReturnFiledSms", jsonParser, async function (request, response) {
    await sendReturnFiledSms(request, response);
  });

  expressServer.all("/{*splat}", (req, res) => {
    return handle(req, res);
  });

  httpServer.listen(port, (err) => {
    if (err) {
      console.error("Failed to start server:", err);
      throw err;
    }
    console.log(`------------> Ready on http://localhost:${port}`);

    // Start cron job after server is listening
    // cron.schedule("* * * * * *", async () => {
    //   try {
    //     const result = await notification();
       
    //   } catch (error) {
    //     console.error("Error executing cron job:", error);
    //   }
    // });
  });

  console.log(
    `> Server listening at http://localhost:${port} as ${
      dev ? "development" : process.env.NODE_ENV
    }`,
  );
});

// cron.schedule("* * * * * *", async () => {
//   try {
//     await checkpaymentstatus();
//     const response = await axios.post(
//       `${process.env.YOUR_BASE_URL}/api/services`,
//       {
//         headers: {
//           "Content-Type": "application/json",
//         },
//       }
//     );
//   } catch (error) {}
//   // Add your task logic here, e.g., database cleanup, sending emails, etc.
// });
