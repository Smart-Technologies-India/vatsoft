import crypto from "crypto";
import CryptoJS from "crypto-js";
import { decrypt } from "./ccavutil.js";
import qs from "querystring";
import prisma from "../prisma/database.js";
import { validateIntentCallbackSecurity } from "./payment-validation.js";
import axios from "axios";

const getMonthNumber = (monthName) => {
  const months = {
    January: 0,
    February: 1,
    March: 2,
    April: 3,
    May: 4,
    June: 5,
    July: 6,
    August: 7,
    September: 8,
    October: 9,
    November: 10,
    December: 11,
  };
  return months[monthName] ?? -1;
};

const isReturnBeforeNov2026 = (monthName, year) => {
  if (!monthName || !year) return false;
  
  const monthNum = getMonthNumber(monthName);
  if (monthNum === -1) return false;
  
  const yearNum = parseInt(year || "0", 10);
  if (yearNum < 2026) return true;
  if (yearNum > 2026) return false;
  
  // For 2026, check if month is before November (month 10)
  return monthNum < 10; // October (9) and earlier
};

const sendReturnFiledSmsByIds = async ({ dvatId, returnId }) => {
  const parsedDvatId = parseInt(dvatId?.toString() || "0", 10);
  const parsedReturnId = parseInt(returnId?.toString() || "0", 10);

  if (!parsedDvatId || !parsedReturnId) {
    return { sent: false, message: "Invalid dvatId or returnId." };
  }

  const dvatRecord = await prisma.dvat04.findFirst({
    where: {
      id: parsedDvatId,
      deletedAt: null,
    },
    select: {
      name: true,
      tradename: true,
      contact_one: true,
    },
  });

  const returnRecord = await prisma.returns_01.findFirst({
    where: {
      id: parsedReturnId,
      dvat04Id: parsedDvatId,
      deletedAt: null,
    },
    select: {
      rr_number: true,
      month: true,
      year: true,
      quarter: true,
    },
  });

  if (!dvatRecord || !returnRecord) {
    return { sent: false, message: "Return or dealer record not found." };
  }

  const contactDigits = (dvatRecord.contact_one ?? "").replace(/\D/g, "");
  const mobile =
    contactDigits.length > 10 ? contactDigits.slice(-10) : contactDigits;

  if (mobile.length !== 10) {
    return { sent: false, message: "Valid mobile not found for dealer." };
  }

  const dealerName = dvatRecord.tradename || "Dealer";
  const returnPeriod = returnRecord.month
    ? `${returnRecord.month} ${returnRecord.year}`
    : `${returnRecord.quarter} ${returnRecord.year}`;
  const ackNumber = returnRecord.rr_number || "NA";

  const smsMessage = encodeURIComponent(
    `Dear ${dealerName}, VAT return for ${returnPeriod} is successfully filed. Acknowledgment No: ${ackNumber}. Thank you! VAT DDD`,
  );

  await fetch(
    `http://sms.smartechwebworks.com/submitsms.jsp?user=dddnhvat&key=781358d943XX&mobile=+91${mobile}&message=${smsMessage}&senderid=VATDDD&accusage=1&entityid=1701174159851422588&tempid=1707174989452986435`,
  );

  return { sent: true, message: "SMS sent successfully." };
};

export const sendReturnFiledSms = async (request, response) => {
  try {
    const { dvatId, returnId } = request.body || {};
    const smsResponse = await sendReturnFiledSmsByIds({ dvatId, returnId });
    response.status(200).json(smsResponse);
  } catch (error) {
    console.log(error);
    response.status(500).json({ sent: false, message: "Unable to send SMS." });
  }
};

export const postRes = (request, response) => {
  var ccavEncResponse = "",
    ccavResponse = "",
    ccavPOST = "";

  //Generate Md5 hash for the key and then convert in base64 string
  var md5 = crypto.createHash("md5").update(process.env.WORKING_KEY).digest();
  var keyBase64 = Buffer.from(md5).toString("base64");

  //Initializing Vector and then convert in base64 string
  var ivBase64 = Buffer.from([
    0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b,
    0x0c, 0x0d, 0x0e, 0x0f,
  ]).toString("base64");

  request.on("data", function (data) {
    ccavEncResponse += data;
    ccavPOST = qs.parse(ccavEncResponse);
    var encryption = ccavPOST.encResp;
    ccavResponse = decrypt(encryption, keyBase64, ivBase64);
  });

  request.on("end", async function () {
    const keysToKeep = [
      "order_id",
      "tracking_id",
      "bank_ref_no",
      "order_status",
      "failure_message",
      "payment_mode",
      "card_name",
      "status_code",
      "status_message",
      "amount",
      "billing_name",
      "merchant_param1",
      "response_code",
      "bene_account",
      "bene_name",
      "bene_ifsc",
      "bene_bank",
      "bene_branch",
      "trans_fee",
    ];

    const pairs = ccavResponse.split("&");
    const result = {};
    pairs.forEach((pair) => {
      const [key, value] = pair.split("=");

      if (keysToKeep.includes(key)) {
        result[key] = value === "null" ? null : decodeURIComponent(value);
      }
    });

    const merchantParam = (result.merchant_param1 || "").toString();
    const challanid = merchantParam.split("_")[0];
    const dvatid = merchantParam.split("_")[1];
    const return_id = merchantParam.split("_")[2];
    const type = merchantParam.split("_")[3] || "DEMAND";

    const parsedChallanId = parseInt(challanid?.toString() || "0", 10);
    const parsedDvatId = parseInt(dvatid?.toString() || "0", 10);
    const parsedReturnId = parseInt(return_id?.toString() || "0", 10);

    const callbackOrderId = (result.order_id || "").toString();

    const paymentIntent = await prisma.payment_intent.findFirst({
      where: {
        gateway_order_id: callbackOrderId,
        completedAt: null,
        failure_reason: null,
        expiresAt: {
          gt: new Date(),
        },
        status: {
          in: ["CREATED", "INITIATED"],
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      include: {
        challan: true,
      },
    });

    const markIntent = async (status, reason = null) => {
      if (!paymentIntent) return;

      await prisma.payment_intent.update({
        where: {
          id: paymentIntent.id,
        },
        data: {
          status,
          completedAt: new Date().toISOString(),
          failure_reason: reason,
        },
      });
    };

    const secretKey = "knf92fg#G$%2Ij309pwkn4gf#WTF#WCc2@#$WTfwe4gFVD";
    const toBase64Url = (str) =>
      str.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const encryptURLData = (data) => {
      const encryptedData = CryptoJS.AES.encrypt(data, secretKey).toString();
      return toBase64Url(encryptedData);
    };

    const appBaseUrl =
      process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    const renderReceiptHtml = ({
      statusTitle,
      statusTone,
      message,
      amount,
      showAmount = true,
      redirectId,
      enableReturnSmsButton = false,
    }) => {
      const toneMap = {
        success: {
          badgeBg: "#dcfce7",
          badgeText: "#166534",
          accent: "#16a34a",
          border: "#86efac",
        },
        aborted: {
          badgeBg: "#fef3c7",
          badgeText: "#92400e",
          accent: "#d97706",
          border: "#fcd34d",
        },
        failed: {
          badgeBg: "#fee2e2",
          badgeText: "#991b1b",
          accent: "#dc2626",
          border: "#fca5a5",
        },
      };

      const tone = toneMap[statusTone] || toneMap.failed;
      const formattedDate = new Date().toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
      const receiptNo = result.order_id || result.tracking_id || "NA";
      const txnId = result.tracking_id || "NA";
      const paidFor = result.billing_name || "VAT Payment";
      const bankRef = result.bank_ref_no || "NA";
      const payMode = result.payment_mode || "NA";
      const statusMsg = result.status_message || result.failure_message || "NA";
      const numericRedirectId = parseInt(
        redirectId?.toString() || challanid?.toString() || "0",
        10,
      );
      const encryptedRedirectId = encryptURLData(numericRedirectId.toString());
      const redirectUrl = new URL(
        `/dashboard/payments/saved-challan/${encryptedRedirectId}`,
        appBaseUrl,
      ).toString();
      const shouldAutoRedirect = !enableReturnSmsButton;

      return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${statusTitle} - Receipt</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        font-family: Inter, Arial, sans-serif;
        background: #f3f4f6;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 20px;
      }
      .receipt {
        width: 100%;
        max-width: 460px;
        background: #ffffff;
        border: 1px solid #e5e7eb;
        border-top: 6px solid ${tone.accent};
        border-radius: 16px;
        overflow: hidden;
        box-shadow: 0 20px 30px -20px rgba(0, 0, 0, 0.2);
      }
      .header { padding: 18px 20px 14px; border-bottom: 1px dashed #d1d5db; }
      .brand { font-size: 13px; color: #6b7280; letter-spacing: 0.8px; }
      .titleRow {
        margin-top: 10px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
      }
      .title { font-size: 24px; color: #111827; font-weight: 700; }
      .badge {
        background: ${tone.badgeBg};
        color: ${tone.badgeText};
        border: 1px solid ${tone.border};
        padding: 5px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
      }
      .subtitle { margin-top: 10px; color: #4b5563; font-size: 14px; }
      .meta { padding: 14px 20px; background: #f9fafb; border-bottom: 1px dashed #d1d5db; }
      .metaItem { display: flex; justify-content: space-between; margin: 6px 0; font-size: 13px; }
      .metaItem .label { color: #6b7280; }
      .metaItem .value { color: #111827; font-weight: 600; text-align: right; margin-left: 10px; }
      .amountWrap { padding: 18px 20px; border-bottom: 1px dashed #d1d5db; }
      .amountBox {
        background: #f9fafb;
        border: 1px solid #e5e7eb;
        border-radius: 12px;
        padding: 14px;
        text-align: center;
      }
      .amountLabel { font-size: 13px; color: #6b7280; }
      .amountValue { margin-top: 6px; font-size: 30px; font-weight: 800; color: #111827; }
      .details { padding: 14px 20px 8px; }
      .row { display: flex; justify-content: space-between; margin-bottom: 10px; gap: 10px; }
      .row .label { color: #6b7280; font-size: 13px; }
      .row .value { color: #111827; font-size: 13px; font-weight: 600; text-align: right; }
      .footer {
        padding: 16px 20px 20px;
        text-align: center;
        color: #4b5563;
        font-size: 13px;
        border-top: 1px dashed #d1d5db;
      }
      .countdown {
        display: inline-block;
        margin-top: 8px;
        padding: 6px 10px;
        border-radius: 8px;
        background: #f3f4f6;
        color: #111827;
        font-weight: 700;
      }
    </style>
  </head>
  <body>
    <main class="receipt">
      <section class="header">
        <p class="brand">VAT DDDNH • TRANSACTION RECEIPT</p>
        <div class="titleRow">
          <h1 class="title">${statusTitle}</h1>
          <span class="badge">${result.order_status || "NA"}</span>
        </div>
        <p class="subtitle">${message}</p>
      </section>

      <section class="meta">
        <div class="metaItem"><span class="label">Receipt No.</span><span class="value">${receiptNo}</span></div>
        <div class="metaItem"><span class="label">Generated On</span><span class="value">${formattedDate}</span></div>
      </section>

      ${showAmount ? `<section class="amountWrap"><div class="amountBox"><p class="amountLabel">Amount</p><p class="amountValue">₹ ${amount || result.amount || "0.00"}</p></div></section>` : ""}

      <section class="details">
        <div class="row"><span class="label">Transaction ID</span><span class="value">${txnId}</span></div>
        <div class="row"><span class="label">Order ID</span><span class="value">${result.order_id || "NA"}</span></div>
        <div class="row"><span class="label">Paid For</span><span class="value">${paidFor}</span></div>
        <div class="row"><span class="label">Bank Ref. No.</span><span class="value">${bankRef}</span></div>
        <div class="row"><span class="label">Payment Mode</span><span class="value">${payMode}</span></div>
        <div class="row"><span class="label">Status Message</span><span class="value">${statusMsg}</span></div>
      </section>

      <section class="footer">
        ${shouldAutoRedirect ? `<p>Redirecting to challan page in <span id="countdown" class="countdown">8</span> seconds...</p>` : `<button id="returnAndSendSmsBtn" class="countdown" style="cursor:pointer;border:1px solid #d1d5db;">Return to Challan Page</button>`}
      </section>
    </main>
    <script>
      (function () {
        var redirectUrl = "${redirectUrl}";
        var shouldAutoRedirect = ${shouldAutoRedirect ? "true" : "false"};
        var enableReturnSmsButton = ${enableReturnSmsButton ? "true" : "false"};
        var dvatId = "${dvatid}";
        var returnId = "${return_id}";

        if (shouldAutoRedirect) {
          var seconds = 8;
          var el = document.getElementById("countdown");
          var timer = setInterval(function () {
            seconds -= 1;
            if (el) el.textContent = String(seconds);
            if (seconds <= 0) {
              clearInterval(timer);
              window.location.href = redirectUrl;
            }
          }, 1000);
          return;
        }

        var btn = document.getElementById("returnAndSendSmsBtn");
        if (!btn) return;

        btn.addEventListener("click", async function () {
          btn.setAttribute("disabled", "disabled");
          btn.textContent = "Please wait...";

          try {
            if (enableReturnSmsButton) {
              await fetch("/sendReturnFiledSms", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  dvatId: dvatId,
                  returnId: returnId,
                }),
              });
            }
          } catch (e) {
            console.log(e);
          }

          window.location.href = redirectUrl;
        });
      })();
    </script>
  </body>
</html>`;
    };

    if (result.order_status == "Aborted") {
      await markIntent("CANCELED", "Payment aborted by user.");

      // Get original challan
      const originalChallan = await prisma.challan.findFirst({
        where: {
          dvatid: dvatid ? parseInt(dvatid) : 0,
          id: challanid ? parseInt(challanid) : 0,
          deletedAt: null,
          deletedById: null,
        },
      });

      // Create new challan with same data
      let redirectChallanId = challanid ? parseInt(challanid) : 0;
      if (originalChallan) {
        const createdChallan = await prisma.challan.create({
          data: {
            dvatid: originalChallan.dvatid,
            cpin: originalChallan.cpin,
            returnid: originalChallan.returnid,
            vat: originalChallan.vat,
            latefees: originalChallan.latefees,
            interest: originalChallan.interest,
            others: originalChallan.others,
            penalty: originalChallan.penalty,
            createdById: originalChallan.createdById,
            expire_date: originalChallan.expire_date,
            total_tax_amount: originalChallan.total_tax_amount,
            reason: "MONTHLYPAYMENT",
            paymentstatus: "CREATED",
            transaction_date: new Date().toISOString(),
            paymentmode: "ONLINE",
            bank_name: originalChallan.bank_name,
            remark: originalChallan.remark,
          },
        });
        redirectChallanId = createdChallan.id;
      }

      // Update original challan
      const update_response = await prisma.challan.update({
        where: {
          id: challanid ? parseInt(challanid) : 0,
        },
        data: {
          paymentstatus: "FAILED",
          order_status: result.order_status,
          deletedAt: new Date().toISOString(),
          deletedById: 1,
        },
      });

      const htmlcode = renderReceiptHtml({
        statusTitle: "Transaction Aborted",
        statusTone: "aborted",
        message: "Payment was cancelled by client before completion.",
        amount: result.amount,
        redirectId: redirectChallanId,
      });
      response.writeHeader(200, { "Content-Type": "text/html" });
      response.write(htmlcode);
      response.end();
    } else if (result.order_status == "Success") {
      // const securityValidation = validateIntentCallbackSecurity({
      //   intent: paymentIntent,
      //   challan: paymentIntent?.challan,
      //   callbackOrderId,
      //   callbackAmount: result.amount,
      //   callbackChallanId: parsedChallanId,
      //   callbackDvatId: parsedDvatId,
      // });

      // if (!securityValidation.ok) {
      //   await markIntent(
      //     "FAILED",
      //     `Payment validation failed: ${securityValidation.reason}`,
      //   );

      //   if (paymentIntent?.challan) {
      //     await prisma.challan.update({
      //       where: {
      //         id: paymentIntent.challan.id,
      //       },
      //       data: {
      //         paymentstatus: "FAILED",
      //         order_status: "FAILED",
      //         failure_message: `Payment validation failed: ${securityValidation.reason}`,
      //         status_message: "Payment validation failed.",
      //         transaction_date: new Date().toISOString(),
      //       },
      //     });
      //   }

      //   const htmlcode = renderReceiptHtml({
      //     statusTitle: "Transaction Failed",
      //     statusTone: "failed",
      //     message: "Payment could not be validated. Please try again.",
      //     amount: result.amount,
      //     redirectId: paymentIntent?.challan?.id || parsedChallanId || 0,
      //   });

      //   response.writeHeader(200, { "Content-Type": "text/html" });
      //   response.write(htmlcode);
      //   response.end();
      //   return;
      // }

      await markIntent("SUCCESS", null);

      if (type == "NEWREGISTRATION") {
        try {
          const res = await prisma.challan.update({
            where: {
              id: parseInt(challanid),
            },
            data: {
              paymentstatus: "PAID",
              track_id: result.tracking_id,
              order_id: result.order_id,
              paymentmode: result.payment_mode.toString().toUpperCase(),
              transaction_date: new Date().toISOString(),
              bank_name: result.bank_ref_no,
              order_status: result.order_status,
              failure_message: result.failure_message,
              card_name: result.card_name,
              status_code: result.status_code,
              status_message: result.status_message,
              response_code: result.response_code,
              bene_account: result.bene_account,
              bene_name: result.bene_name,
              bene_ifsc: result.bene_ifsc,
              bene_bank: result.bene_bank,
              bene_branch: result.bene_branch,
              trans_fee: result.trans_fee,
              deletedAt: null,
              deletedById: null,
            },
            include: {
              dvat: true,
              returns_01: true,
            },
          });

          // Create interest_working record if returns_01 exists
          if (res.dvat && res.returns_01) {
            const isquar = res.dvat.frequencyFilings === "QUARTERLY";

            // Quarter to months mapping
            const quarterMonthsMap = {
              QUARTER1: ["April", "May", "June"],
              QUARTER2: ["July", "August", "September"],
              QUARTER3: ["October", "November", "December"],
              QUARTER4: ["January", "February", "March"],
            };

            // Calculate due date based on quarterly or monthly filing
            const monthNames = [
              "January",
              "February",
              "March",
              "April",
              "May",
              "June",
              "July",
              "August",
              "September",
              "October",
              "November",
              "December",
            ];

            const paymentDate = new Date(res.transaction_date ?? "");
            const returnMonth = res.returns_01?.month;
            const returnYear = res.returns_01?.year;

            // Get month index from month name
            const monthIndex = monthNames.indexOf(returnMonth ?? "");

            let dueDateYear = parseInt(
              returnYear ?? new Date().getFullYear().toString(),
            );
            let dueDateMonth;

            if (isquar) {
              // Get current month name

              const currentMonthName = monthNames[paymentDate.getMonth()];

              // Find which quarter the payment month belongs to and get first month of next quarter
              let nextQuarterFirstMonth = "April"; // Default
              for (const [quarter, months] of Object.entries(
                quarterMonthsMap,
              )) {
                if (months.includes(currentMonthName)) {
                  // Get first month of next quarter
                  if (quarter === "QUARTER1") {
                    nextQuarterFirstMonth = "July";
                  } else if (quarter === "QUARTER2") {
                    nextQuarterFirstMonth = "October";
                  } else if (quarter === "QUARTER3") {
                    nextQuarterFirstMonth = "January";
                  } else if (quarter === "QUARTER4") {
                    nextQuarterFirstMonth = "April";
                  }
                  break;
                }
              }

              dueDateMonth = monthNames.indexOf(nextQuarterFirstMonth);

              // If next quarter month is earlier in the year, it's next year
              if (dueDateMonth < monthIndex) {
                dueDateYear++;
              }
            } else {
              // For monthly filing: 15th of next month
              dueDateMonth = monthIndex + 1; // Next month

              if (dueDateMonth > 11) {
                // If it goes beyond December (11)
                dueDateMonth = 0; // January
                dueDateYear++;
              }
            }

            const dueDate = new Date(dueDateYear, dueDateMonth, 15);

            // Calculate days late based on payment date vs due date
            const daysLate = Math.max(
              0,
              Math.floor(
                (paymentDate.getTime() - dueDate.getTime()) /
                  (1000 * 60 * 60 * 24),
              ),
            );

            if (
              !(res.total_tax_amount == "0" || res.total_tax_amount == null)
            ) {
              const isexist = await prisma.interest_working.findFirst({
                where: {
                  dvatId: res.dvat.id,
                  returnId: res.returns_01.id,
                  challanId: res.id,
                },
              });
              if (!isexist) {
                await prisma.interest_working.create({
                  data: {
                    dvatId: res.dvat.id,
                    returnId: res.returns_01.id,
                    challanId: res.id,
                    month: res.returns_01.month,
                    outstanding_before: 0,
                    interest: 0,
                    payment_date: paymentDate,
                    amount: res.total_tax_amount,
                    due_date: dueDate,
                    days_late: daysLate,
                    status: "ACTIVE",
                  },
                });
              }
            }
          }

          const encodedMessage = encodeURIComponent(
            `Payment of ₹ ${res.total_tax_amount} has been successfully received. Transaction ID: ${res.track_id}. -VAT DDD.`,
          );

          await axios.get(
            `http://sms.smartechwebworks.com/submitsms.jsp?user=dddnhvat&key=781358d943XX&mobile=+91${res.dvat.contact_one}&message=${encodedMessage}&senderid=VATDDD&accusage=1&entityid=1701174159851422588&tempid=1777178635621857685`,
          );
        } catch (e) {
          console.log(e);
        }

        // const NewBidSubmitted = `https://api.arihantsms.com/api/v2/SendSMS?SenderId=DNHPDA&Is_Unicode=false&Is_Flash=false&Message=Thank%20you%20for%20submitting%20your%20bid.%20We%20have%20received%20it%20successfully.%20You%20will%20be%20notified%20of%20any%20updates%20or%20further%20actions.%20-%20PDA%2C%20DNH.&MobileNumbers=91${mobile_number}&ApiKey=rL56LBkGeOa1MKFm5SrSKtz%2Bq55zMVdxk5PNvQkg2nY%3D&ClientId=ebff4d6c-072b-4342-b71f-dcca677713f8`;

        // await axios.get(NewBidSubmitted);
      } else if (type == "RETURN") {
        try {
          const challan = await prisma.challan.update({
            where: {
              id: parseInt(challanid),
            },
            data: {
              paymentstatus: "PAID",
              track_id: result.tracking_id,
              order_id: result.order_id,
              paymentmode: result.payment_mode.toString().toUpperCase(),
              transaction_date: new Date().toISOString(),
              bank_name: result.bank_ref_no,
              order_status: result.order_status,
              failure_message: result.failure_message,
              card_name: result.card_name,
              status_code: result.status_code,
              status_message: result.status_message,
              response_code: result.response_code,
              bene_account: result.bene_account,
              bene_name: result.bene_name,
              bene_ifsc: result.bene_ifsc,
              bene_bank: result.bene_bank,
              bene_branch: result.bene_branch,
              trans_fee: result.trans_fee,
              returnid: parsedReturnId || null,
              deletedAt: null,
              deletedById: null,
            },
            include: {
              dvat: true,
              returns_01: true,
            },
          });

          // Create interest_working record if returns_01 exists
          if (challan.dvat && challan.returns_01) {
            const isquar = challan.dvat.frequencyFilings === "QUARTERLY";

            // Quarter to months mapping
            const quarterMonthsMap = {
              QUARTER1: ["April", "May", "June"],
              QUARTER2: ["July", "August", "September"],
              QUARTER3: ["October", "November", "December"],
              QUARTER4: ["January", "February", "March"],
            };

            // Calculate due date based on quarterly or monthly filing
            const monthNames = [
              "January",
              "February",
              "March",
              "April",
              "May",
              "June",
              "July",
              "August",
              "September",
              "October",
              "November",
              "December",
            ];

            const paymentDate = new Date(challan.transaction_date ?? "");
            const returnMonth = challan.returns_01?.month;
            const returnYear = challan.returns_01?.year;

            // Get month index from month name
            const monthIndex = monthNames.indexOf(returnMonth ?? "");

            let dueDateYear = parseInt(
              returnYear ?? new Date().getFullYear().toString(),
            );
            let dueDateMonth;

            if (isquar) {
              // Get current month name

              const currentMonthName = monthNames[paymentDate.getMonth()];

              // Find which quarter the payment month belongs to and get first month of next quarter
              let nextQuarterFirstMonth = "April"; // Default
              for (const [quarter, months] of Object.entries(
                quarterMonthsMap,
              )) {
                if (months.includes(currentMonthName)) {
                  // Get first month of next quarter
                  if (quarter === "QUARTER1") {
                    nextQuarterFirstMonth = "July";
                  } else if (quarter === "QUARTER2") {
                    nextQuarterFirstMonth = "October";
                  } else if (quarter === "QUARTER3") {
                    nextQuarterFirstMonth = "January";
                  } else if (quarter === "QUARTER4") {
                    nextQuarterFirstMonth = "April";
                  }
                  break;
                }
              }

              dueDateMonth = monthNames.indexOf(nextQuarterFirstMonth);

              // If next quarter month is earlier in the year, it's next year
              if (dueDateMonth < monthIndex) {
                dueDateYear++;
              }
            } else {
              // For monthly filing: 15th of next month
              dueDateMonth = monthIndex + 1; // Next month

              if (dueDateMonth > 11) {
                // If it goes beyond December (11)
                dueDateMonth = 0; // January
                dueDateYear++;
              }
            }

            const dueDate = new Date(dueDateYear, dueDateMonth, 15);

            // Calculate days late based on payment date vs due date
            const daysLate = Math.max(
              0,
              Math.floor(
                (paymentDate.getTime() - dueDate.getTime()) /
                  (1000 * 60 * 60 * 24),
              ),
            );

            if (
              !(
                challan.total_tax_amount == "0" ||
                challan.total_tax_amount == null
              )
            ) {
              const isexist = await prisma.interest_working.findFirst({
                where: {
                  dvatId: challan.dvat.id,
                  returnId: challan.returns_01.id,
                  challanId: challan.id,
                },
              });
              if (!isexist) {
                await prisma.interest_working.create({
                  data: {
                    dvatId: challan.dvat.id,
                    returnId: challan.returns_01.id,
                    challanId: challan.id,
                    month: challan.returns_01.month,
                    outstanding_before: 0,
                    interest: 0,
                    payment_date: paymentDate,
                    amount: challan.total_tax_amount,
                    due_date: dueDate,
                    days_late: daysLate,
                    status: "ACTIVE",
                  },
                });
              }
            }
          }

          const encodedMessage = encodeURIComponent(
            `Payment of ₹ ${challan.total_tax_amount} has been successfully received. Transaction ID: ${challan.track_id}. -VAT DDD.`,
          );

          await axios.get(
            `http://sms.smartechwebworks.com/submitsms.jsp?user=dddnhvat&key=781358d943XX&mobile=+91${challan.dvat.contact_one}&message=${encodedMessage}&senderid=VATDDD&accusage=1&entityid=1701174159851422588&tempid=1777178635621857685`,
          );

          const htmlcode = renderReceiptHtml({
            statusTitle: "Transaction Successful",
            statusTone: "success",
            message: "Your payment has been received successfully.",
            amount: result.amount,
            redirectId: challan.id,
            enableReturnSmsButton: true,
          });

          response.writeHeader(200, { "Content-Type": "text/html" });
          response.write(htmlcode);
          response.end();

          if (!challan.returnid) {
            return;
          }

          void (async () => {
            try {
              await prisma.returns_01.update({
                where: {
                  id: challan.returnid,
                },
                data: {
                  paymentmode: result.payment_mode.toString().toUpperCase(),
                  transaction_date: new Date().toISOString(),
                  track_id: result.tracking_id,
                  bank_name: result.bank_ref_no,
                  transaction_id: result.order_id,
                  status: "PAID",
                },
              });
            } catch (backgroundError) {
              console.log(backgroundError);
            }
          })();

          return;
        } catch (e) {
          console.log(e);
        }

        // const RentIsPaid = `https://api.arihantsms.com/api/v2/SendSMS?SenderId=DNHPDA&Is_Unicode=false&Is_Flash=false&Message=Confirmation%3A%20Your%20rent%20for%20${updatedata.shop.shop_category.name}%20at%20${updatedata.shop.property.name}%20has%20been%20paid.%20We%20appreciate%20your%20timely%20payment%20-DNH%20PDA.&MobileNumbers=91${updatedata.user.contactone}&ApiKey=rL56LBkGeOa1MKFm5SrSKtz%2Bq55zMVdxk5PNvQkg2nY%3D&ClientId=ebff4d6c-072b-4342-b71f-dcca677713f8`;

        // const message_response = await fetch(RentIsPaid, {
        //   method: "GET",
        //   headers: {
        //     "Content-Type": "application/json",
        //   },
        // });
      } else if (type == "DEMAND") {
        try {
          const challan = await prisma.challan.update({
            where: {
              id: parseInt(challanid),
            },
            data: {
              paymentstatus: "PAID",
              track_id: result.tracking_id,
              order_id: result.order_id,
              paymentmode: result.payment_mode.toString().toUpperCase(),
              transaction_date: new Date().toISOString(),
              bank_name: result.bank_ref_no,
              order_status: result.order_status,
              failure_message: result.failure_message,
              card_name: result.card_name,
              status_code: result.status_code,
              status_message: result.status_message,
              response_code: result.response_code,
              bene_account: result.bene_account,
              bene_name: result.bene_name,
              bene_ifsc: result.bene_ifsc,
              bene_bank: result.bene_bank,
              bene_branch: result.bene_branch,
              trans_fee: result.trans_fee,
              returnid: parsedReturnId || null,
              deletedAt: null,
              deletedById: null,
            },
            include: {
              dvat: true,
              returns_01: true,
            },
          });

          // Create interest_working record if returns_01 exists
          if (challan.dvat && challan.returns_01) {
            const isquar = challan.dvat.frequencyFilings === "QUARTERLY";

            // Quarter to months mapping
            const quarterMonthsMap = {
              QUARTER1: ["April", "May", "June"],
              QUARTER2: ["July", "August", "September"],
              QUARTER3: ["October", "November", "December"],
              QUARTER4: ["January", "February", "March"],
            };

            // Calculate due date based on quarterly or monthly filing
            const monthNames = [
              "January",
              "February",
              "March",
              "April",
              "May",
              "June",
              "July",
              "August",
              "September",
              "October",
              "November",
              "December",
            ];

            const paymentDate = new Date(challan.transaction_date ?? "");
            const returnMonth = challan.returns_01?.month;
            const returnYear = challan.returns_01?.year;

            // Get month index from month name
            const monthIndex = monthNames.indexOf(returnMonth ?? "");

            let dueDateYear = parseInt(
              returnYear ?? new Date().getFullYear().toString(),
            );
            let dueDateMonth;

            if (isquar) {
              // Get current month name

              const currentMonthName = monthNames[paymentDate.getMonth()];

              // Find which quarter the payment month belongs to and get first month of next quarter
              let nextQuarterFirstMonth = "April"; // Default
              for (const [quarter, months] of Object.entries(
                quarterMonthsMap,
              )) {
                if (months.includes(currentMonthName)) {
                  // Get first month of next quarter
                  if (quarter === "QUARTER1") {
                    nextQuarterFirstMonth = "July";
                  } else if (quarter === "QUARTER2") {
                    nextQuarterFirstMonth = "October";
                  } else if (quarter === "QUARTER3") {
                    nextQuarterFirstMonth = "January";
                  } else if (quarter === "QUARTER4") {
                    nextQuarterFirstMonth = "April";
                  }
                  break;
                }
              }

              dueDateMonth = monthNames.indexOf(nextQuarterFirstMonth);

              // If next quarter month is earlier in the year, it's next year
              if (dueDateMonth < monthIndex) {
                dueDateYear++;
              }
            } else {
              // For monthly filing: 15th of next month
              dueDateMonth = monthIndex + 1; // Next month

              if (dueDateMonth > 11) {
                // If it goes beyond December (11)
                dueDateMonth = 0; // January
                dueDateYear++;
              }
            }

            const dueDate = new Date(dueDateYear, dueDateMonth, 15);

            // Calculate days late based on payment date vs due date
            const daysLate = Math.max(
              0,
              Math.floor(
                (paymentDate.getTime() - dueDate.getTime()) /
                  (1000 * 60 * 60 * 24),
              ),
            );

            if (
              !(
                challan.total_tax_amount == "0" ||
                challan.total_tax_amount == null
              )
            ) {
              const isexist = await prisma.interest_working.findFirst({
                where: {
                  dvatId: challan.dvat.id,
                  returnId: challan.returns_01.id,
                  challanId: challan.id,
                },
              });
              if (!isexist) {
                await prisma.interest_working.create({
                  data: {
                    dvatId: challan.dvat.id,
                    returnId: challan.returns_01.id,
                    challanId: challan.id,
                    month: challan.returns_01.month,
                    outstanding_before: 0,
                    interest: 0,
                    payment_date: paymentDate,
                    amount: challan.total_tax_amount,
                    due_date: dueDate,
                    days_late: daysLate,
                    status: "ACTIVE",
                  },
                });
              }
            }
          }

          const encodedMessage = encodeURIComponent(
            `Payment of ₹ ${challan.total_tax_amount} has been successfully received. Transaction ID: ${challan.track_id}. -VAT DDD.`,
          );

          await axios.get(
            `http://sms.smartechwebworks.com/submitsms.jsp?user=dddnhvat&key=781358d943XX&mobile=+91${challan.dvat.contact_one}&message=${encodedMessage}&senderid=VATDDD&accusage=1&entityid=1701174159851422588&tempid=1777178635621857685`,
          );

          const refineryMarker = (challan.remark || "").toString();
          const isRefineryVatPayment =
            refineryMarker.startsWith("REFINERY_SALE_VAT#");

          const isSaleVatPayment = refineryMarker.startsWith("SALE_LIQUOR#");

          if (isRefineryVatPayment) {
            const markerParts = refineryMarker.split("#");
            const markerInvoiceNo = markerParts[1] || "";
            const markerRefineryId = parseInt(markerParts[2] || "0", 10);
            const markerSellerTinId = parseInt(markerParts[3] || "0", 10);
            const markerSaleId = parseInt(markerParts[4] || "0", 10);

            if (
              markerInvoiceNo &&
              markerRefineryId > 0 &&
              markerSellerTinId > 0
            ) {
              // Update refinery sale status to VATPAID
              await prisma.refinery_sale.updateMany({
                where: {
                  invoice_number: markerInvoiceNo,
                  refineryId: markerRefineryId,
                  seller_tin_numberId: markerSellerTinId,
                  refinery_status: "SALE",
                  deletedAt: null,
                  deletedById: null,
                  status: "ACTIVE",
                },
                data: {
                  refinery_status: "VATPAID",
                  challanId: challan.id,
                  updatedById: challan.createdById,
                },
              });

              // Handle wallet update only on successful payment
              // Extract total VAT and payable amount from challan remark
              const totalVatMatch = refineryMarker.match(/TOTAL_VAT:([^#]+)/);
              const payableAmountMatch =
                refineryMarker.match(/PAYABLE:([^#]+)/);

              const totalVatAmount = totalVatMatch
                ? parseFloat(totalVatMatch[1])
                : 0;
              const payableAmount = payableAmountMatch
                ? parseFloat(payableAmountMatch[1])
                : 0;

              const dvatRecord = await prisma.dvat04.findUnique({
                where: { id: challan.dvatid },
                select: { wallet: true },
              });

              if (
                dvatRecord &&
                Number.parseFloat(dvatRecord.wallet || "0") > 0
              ) {
                if (totalVatAmount > 0) {
                  try {
                    const oldWallet = Number.parseFloat(
                      dvatRecord.wallet || "0",
                    );

                    // Calculate wallet contribution (how much wallet can contribute to VAT payment)
                    const walletContribution = Math.min(
                      oldWallet,
                      totalVatAmount,
                    );

                    // New wallet after using wallet balance
                    const newWallet = oldWallet - walletContribution;

                    const is_exist_payment =
                      await prisma.wallet_history.findFirst({
                        where: {
                          dvatId: challan.dvatid,
                          invoice_number: `WALLET_TOPUP_${challan.cpin}`,
                          status: "ACTIVE",
                        },
                      });

                    if (!is_exist_payment) {
                      // Update wallet in dvat04
                      await prisma.dvat04.update({
                        where: { id: challan.dvatid },
                        data: {
                          wallet: newWallet.toFixed(2),
                          updatedById: challan.createdById,
                        },
                      });

                      // Create wallet history entry
                      await prisma.wallet_history.create({
                        data: {
                          dvatId: challanDvatId,
                          refineryId: markerRefineryId,
                          type: "DEBIT",
                          status: "ACTIVE",
                          difference_amount: walletContribution.toFixed(2),
                          old_wallet: oldWallet.toFixed(2),
                          new_wallet: newWallet.toFixed(2),
                          old_quantity: "0",
                          new_quantity: "0",
                          old_amount: oldWallet.toFixed(2),
                          new_amount: walletContribution.toFixed(2),
                          invoice_number: markerInvoiceNo,
                        },
                      });
                    }
                  } catch (walletError) {
                    console.log(
                      "Error updating wallet for refinery VAT payment:",
                      walletError,
                    );
                    // Don't fail the payment if wallet update fails
                  }
                }
              }
            }
          } else if (isSaleVatPayment) {
            const markerParts = refineryMarker.split("#");
            const markerInvoiceNo = markerParts[1] || "";
            const markerDvatId = parseInt(markerParts[2] || "0", 10);

            const dvat = await prisma.dvat04.findUnique({
              where: { id: markerDvatId, deletedAt: null, deletedById: null },
            });

            // Update challan status to PAID
            await prisma.challan.updateMany({
              where: {
                dvatid: markerDvatId,
                remark: refineryMarker,
                deletedAt: null,
                deletedById: null,
              },
              data: {
                paymentstatus: "PAID",
                paymentmode: "ONLINE",
                transaction_date: new Date(),
                bank_name: "CCAVENUE",
                track_id: track_id,
              },
            });

            await prisma.daily_sale.updateMany({
              where: {
                invoice_number: markerInvoiceNo,
                dvat04Id: markerDvatId,
                // seller_tin_numberId: markerSellerTinId,
                deletedAt: null,
                deletedById: null,
              },
              data: {
                is_paid: true,
              },
            });

            const urn_respone = await prisma.daily_sale.findMany({
              where: {
                invoice_number: markerInvoiceNo,
                dvat04Id: markerDvatId,
                // seller_tin_numberId: markerSellerTinId,
                deletedAt: null,
                deletedById: null,
              },
              select: {
                urn_number: true,
              },
            });

            const sellerdata = await prisma.tin_number_master.findUnique({
              where: { id: markerSellerTinId },
            });

            const is_paid = dvat.commodity !== "WHOLESALER";

            // Update transport_permit table for wallet payment
            await prisma.transport_permit.create({
              data: {
                invoiceNumber: markerInvoiceNo,
                invoiceDate: urn_respone[0]?.invoice_date ?? new Date(),
                sellerDvatTinNumber: dvat.tinNumber ?? "",
                sellerDvatTradeName: dvat.tradename ?? "",
                purchaserDvatTradeName: sellerdata?.name_of_dealer ?? "",
                purchaserDvatTinNumber: sellerdata?.tin_number ?? "",
                status: "ACTIVE",
                items: urn_respone.length,
                is_paid: is_paid,
                is_wallet: false,
                paid_date: is_paid ? new Date() : null,
                office: dvat.selectOffice ?? "Dadra_Nagar_Haveli",
              },
            });

            const urnNumbers = urn_respone
              .map((sale) => sale.urn_number)
              .filter((val) => val !== null && val !== undefined && val !== "");
            await prisma.daily_purchase.updateMany({
              where: {
                urn_number: {
                  in: urnNumbers,
                },
                deletedAt: null,
                deletedBy: null,
              },
              data: {
                payment_status: "PAID",
              },
            });
          } else if (refineryMarker.startsWith("LIQUOR_SALE#")) {
            // Handle liquor sale VAT payment
            const markerParts = refineryMarker.split("#");
            const markerInvoiceNo = markerParts[1] || "";
            const markerSellerTinId = parseInt(markerParts[2] || "0", 10);
            const markerDvatId = parseInt(markerParts[3] || "0", 10);

            const dvat = await prisma.dvat04.findUnique({
              where: { id: markerDvatId, deletedAt: null, deletedById: null },
            });

            const stock = await prisma.daily_purchase.findMany({
              where: {
                dvat04Id: markerDvatId,
                invoice_number: markerInvoiceNo,
                seller_tin_numberId: markerSellerTinId,
                deletedAt: null,
                deletedById: null,
                status: "ACTIVE",
                is_accept: false,
              },
            });
            const isres = dvat.commodity == "RESTAURANT";

            // update or create each stock
            for (const row of stock) {
              const isstock = await prisma.stock.findFirst({
                where: {
                  deletedAt: null,
                  deletedById: null,
                  status: "ACTIVE",
                  dvat04Id: markerDvatId,
                  commodity_masterId: row.commodity_masterId,
                },
              });
              const quantity = isres
                ? row.quantity * isstock.pack_size
                : row.quantity;

              const stock_response = await prisma.stock.upsert({
                where: {
                  id: isstock ? isstock.id : 0,
                },
                update: {
                  quantity: quantity + (isstock ? isstock.quantity : 0),
                  updatedById: challan.createdById,
                },
                create: {
                  quantity: quantity,
                  commodity_masterId: row.commodity_masterId,
                  dvat04Id: markerDvatId,
                  createdById: challan.createdById,
                  status: "ACTIVE",
                },
              });

              if (!stock_response) {
                throw new Error("Unable to update or create stock.");
              }

              const purchases_update = await prisma.daily_purchase.update({
                where: {
                  id: row.id,
                  status: "ACTIVE",
                  deletedAt: null,
                  deletedById: null,
                },
                data: {
                  is_accept: true,
                  payment_status: "DEALER_PAID",
                },
              });

              const sales_update = await prisma.daily_sale.updateMany({
                where: {
                  urn_number: row.urn_number,
                  status: "ACTIVE",
                  deletedAt: null,
                  deletedById: null,
                },
                data: {
                  is_accept: true,
                },
              });

              if (!sales_update) {
                throw new Error("Unable to update sale records");
              }
            }

            const sellerdata = await prisma.tin_number_master.findUnique({
              where: { id: markerSellerTinId },
            });
            await prisma.transport_permit.deleteMany({
              where: {
                sellerDvatTinNumber: dvat04.tinNumber ?? "",
                purchaserDvatTinNumber: sellerdata?.tin_number ?? "",
                invoiceNumber: urn_respone[0]?.invoice_number ?? "",
                status: "ACTIVE",
                is_paid: true,
              },
            });

            // Update transport_permit table for wallet payment
            await prisma.transport_permit.updateMany({
              where: {
                sellerDvatTinNumber: sellerdata?.tin_number ?? "",
                purchaserDvatTinNumber: dvat.tinNumber ?? "",
                invoiceNumber: urn_respone[0]?.invoice_number ?? "",
                status: "ACTIVE",
              },
              data: {
                is_paid: true,
                is_wallet: false,
                paid_date: new Date(),
              },
            });
          } else {
            // Handle wallet top-up payments
            const isWalletTopup = refineryMarker.startsWith("WALLET_TOPUP#");

            if (isWalletTopup) {
              // Extract amount from challan remark
              const amountMatch = refineryMarker.match(/AMOUNT:([^#]+)/);
              const topupAmount = amountMatch ? parseFloat(amountMatch[1]) : 0;
              const challanDvatId = challan.dvatid;

              if (topupAmount > 0) {
                try {
                  // Get current wallet amount
                  const dvatRecord = await prisma.dvat04.findUnique({
                    where: { id: challanDvatId },
                    select: { wallet: true },
                  });

                  if (dvatRecord) {
                    const oldWallet = Number.parseFloat(
                      dvatRecord.wallet || "0",
                    );
                    const newWallet = oldWallet + topupAmount;

                    const is_exist_payment =
                      await prisma.wallet_history.findFirst({
                        where: {
                          dvatId: challanDvatId,
                          invoice_number: `WALLET_TOPUP_${challan.cpin}`,
                          status: "ACTIVE",
                        },
                      });

                    if (!is_exist_payment) {
                      // Update wallet in dvat04
                      await prisma.dvat04.update({
                        where: { id: challanDvatId },
                        data: {
                          wallet: newWallet.toFixed(2),
                          updatedById: challan.createdById,
                        },
                      });

                      // Create wallet history entry
                      await prisma.wallet_history.create({
                        data: {
                          dvatId: challanDvatId,
                          refineryId: 1, // Using 1 as placeholder for wallet top-up
                          type: "CREDIT",
                          status: "ACTIVE",
                          difference_amount: topupAmount.toFixed(2),
                          old_wallet: oldWallet.toFixed(2),
                          new_wallet: newWallet.toFixed(2),
                          old_quantity: "0",
                          new_quantity: "0",
                          old_amount: "0",
                          new_amount: topupAmount.toFixed(2),
                          invoice_number: `WALLET_TOPUP_${challan.cpin}`,
                        },
                      });
                    }
                  }
                } catch (walletError) {
                  console.log(
                    "Error updating wallet for wallet top-up payment:",
                    walletError,
                  );
                  // Don't fail the payment if wallet update fails
                }
              }
            } else if (refineryMarker.startsWith("LIQUOR_WALLET_TOPUP#")) {
              // Handle liquor wallet top-up payments
              const amountMatch = refineryMarker.match(/AMOUNT:([^#]+)/);
              const topupAmount = amountMatch ? parseFloat(amountMatch[1]) : 0;
              const challanDvatId = challan.dvatid;

              if (topupAmount > 0) {
                try {
                  // Check if return is before November 1, 2026
                  const returnMonth = challan.returns_01?.month;
                  const returnYear = challan.returns_01?.year;
                  
                  if (isReturnBeforeNov2026(returnMonth, returnYear)) {
                    console.log(
                      `Skipping wallet update and history entry for return before Nov 1, 2026: ${returnMonth} ${returnYear}. Updating challan reason to MONTHLYPAYMENT.`,
                    );
                    
                    // Update challan with reason MONTHLYPAYMENT for pre-Nov 1, 2026 returns
                    await prisma.challan.update({
                      where: { id: challan.id },
                      data: {
                        reason: "MONTHLYPAYMENT",
                        updatedById: challan.createdById,
                      },
                    });
                    
                    return; // Skip wallet update and history creation
                  }

                  // Get current wallet amount
                  const dvatRecord = await prisma.dvat04.findUnique({
                    where: { id: challanDvatId },
                    select: { wallet: true },
                  });

                  if (dvatRecord) {
                    const oldWallet = Number.parseFloat(
                      dvatRecord.wallet || "0",
                    );
                    const newWallet = oldWallet + topupAmount;

                    const is_exist_payment =
                      await prisma.liquor_wallet_history.findFirst({
                        where: {
                          dvatId: challanDvatId,
                          invoice_number: `LIQUOR_TOPUP_${challan.cpin}`,
                          status: "ACTIVE",
                        },
                      });

                    if (!is_exist_payment) {
                      // Update wallet in dvat04
                      await prisma.dvat04.update({
                        where: { id: challanDvatId },
                        data: {
                          wallet: newWallet.toFixed(2),
                          updatedById: challan.createdById,
                        },
                      });
                      // Create liquor wallet history entry
                      await prisma.liquor_wallet_history.create({
                        data: {
                          dvatId: challanDvatId,
                          sellerId: 1, // Using 1 as placeholder for wallet top-up
                          type: "CREDIT",
                          status: "ACTIVE",
                          old_wallet: oldWallet.toFixed(2),
                          new_wallet: newWallet.toFixed(2),
                          invoice_number: `LIQUOR_TOPUP_${challan.cpin}`,
                          amount: topupAmount.toFixed(2),
                        },
                      });
                    }
                  }
                } catch (walletError) {
                  console.log(
                    "Error updating wallet for liquor wallet top-up payment:",
                    walletError,
                  );
                  // Don't fail the payment if wallet update fails
                }
              }
            }
          }

          const htmlcode = renderReceiptHtml({
            statusTitle: "Transaction Successful",
            statusTone: "success",
            message: "Your payment has been received successfully.",
            amount: result.amount,
            redirectId: challan.id,
            enableReturnSmsButton: false,
          });

          response.writeHeader(200, { "Content-Type": "text/html" });
          response.write(htmlcode);
          response.end();

          if (!challan.returnid) {
            return;
          }

          void (async () => {
            try {
              const get_rr_number = (returnRecord) => {
                const rr_no =
                  returnRecord?.dvat04?.tinNumber?.toString().slice(-4) ||
                  "0000";
                const today = new Date();
                const month = ("0" + (today.getMonth() + 1)).slice(-2);
                const day = ("0" + today.getDate()).slice(-2);
                const generatedReturnId =
                  parseInt(returnRecord?.id?.toString() ?? "0", 10) + 4000;

                return `${rr_no}${month}${day}${generatedReturnId}`;
              };

              const returnToUpdate = await prisma.returns_01.findFirst({
                where: {
                  id: challan.returnid,
                  deletedAt: null,
                  deletedById: null,
                },
                include: {
                  dvat04: true,
                  challan: true,
                },
              });

              if (!returnToUpdate) {
                throw new Error("Return record not found for paid challan.");
              }

              await prisma.returns_01.update({
                where: {
                  id: challan.returnid,
                },
                data: {
                  rr_number: get_rr_number(returnToUpdate),
                  paymentmode: result.payment_mode.toString().toUpperCase(),
                  transaction_date: new Date().toISOString(),
                  track_id: result.tracking_id,
                  bank_name: result.bank_ref_no,
                  transaction_id: result.order_id,
                  status: "PAID",
                },
              });

              const getMonthGroup = (currentMonth) => {
                const monthGroups = [
                  ["April", "May", "June"],
                  ["July", "August", "September"],
                  ["October", "November", "December"],
                  ["January", "February", "March"],
                ];

                for (const group of monthGroups) {
                  if (group.includes(currentMonth)) {
                    return group;
                  }
                }

                return [];
              };

              if (returnToUpdate.dvat04?.frequencyFilings === "QUARTERLY") {
                const groupedMonths = getMonthGroup(returnToUpdate.month ?? "");
                const monthsToUpdate =
                  groupedMonths.length > 0
                    ? groupedMonths
                    : [returnToUpdate.month ?? ""];
                const filingDate = new Date();

                const quarterlyReturns = await prisma.returns_01.findMany({
                  where: {
                    dvat04Id: returnToUpdate.dvat04Id,
                    year: returnToUpdate.year,
                    month: { in: monthsToUpdate },
                    deletedAt: null,
                    deletedById: null,
                  },
                  include: {
                    dvat04: true,
                  },
                });

                await Promise.all(
                  quarterlyReturns.map((quarterlyReturn) =>
                    prisma.returns_01.update({
                      where: {
                        id: quarterlyReturn.id,
                      },
                      data: {
                        rr_number: get_rr_number(quarterlyReturn),
                        paymentmode: result.payment_mode
                          .toString()
                          .toUpperCase(),
                        transaction_date: new Date().toISOString(),
                        track_id: result.tracking_id,
                        bank_name: result.bank_ref_no,
                        transaction_id: result.order_id,
                        status: "PAID",
                      },
                    }),
                  ),
                );

                const recordsToUpdate = await prisma.return_filing.findMany({
                  where: {
                    filing_status: false,
                    dvatid: returnToUpdate.dvat04Id,
                    filing_date: null,
                    year: returnToUpdate.year,
                    deletedAt: null,
                    deletedById: null,
                    month: { in: monthsToUpdate },
                  },
                });

                await Promise.all(
                  recordsToUpdate.map((record) =>
                    prisma.return_filing.update({
                      where: { id: record.id },
                      data: {
                        filing_date: filingDate,
                        filing_status: true,
                        return_status:
                          record.due_date && record.due_date >= filingDate
                            ? "FILED"
                            : "LATEFILED",
                      },
                    }),
                  ),
                );
              } else {
                const filingDate = new Date();

                const recordsToUpdate = await prisma.return_filing.findMany({
                  where: {
                    filing_status: false,
                    dvatid: returnToUpdate.dvat04Id,
                    filing_date: null,
                    year: returnToUpdate.year,
                    deletedAt: null,
                    deletedById: null,
                    month: returnToUpdate.month ?? "",
                  },
                });

                await Promise.all(
                  recordsToUpdate.map((record) =>
                    prisma.return_filing.update({
                      where: { id: record.id },
                      data: {
                        filing_date: filingDate,
                        filing_status: true,
                        return_status:
                          record.due_date && record.due_date >= filingDate
                            ? "FILED"
                            : "LATEFILED",
                      },
                    }),
                  ),
                );
              }
            } catch (backgroundError) {
              console.log(backgroundError);
            }
          })();

          return;
        } catch (e) {
          console.log(e);
        }

        // const RentIsPaid = `https://api.arihantsms.com/api/v2/SendSMS?SenderId=DNHPDA&Is_Unicode=false&Is_Flash=false&Message=Your%20booking%20at%20${updatedata.daily_shop.property.name}%20at%20${updatedata.daily_shop.name}%20is%20due.%20Please%20pay%20to%20confirm.%20Failing%20to%20pay%20would%20cancel%20booking.%20%E2%80%93DNHPDA.&MobileNumbers=91${updatedata.user.contactone}&ApiKey=rL56LBkGeOa1MKFm5SrSKtz%2Bq55zMVdxk5PNvQkg2nY%3D&ClientId=ebff4d6c-072b-4342-b71f-dcca677713f8`;

        // const message_response = await fetch(RentIsPaid, {
        //   method: "GET",
        //   headers: {
        //     "Content-Type": "application/json",
        //   },
        // });

        // const RentIsPaid2 = `https://api.arihantsms.com/api/v2/SendSMS?SenderId=DNHPDA&Is_Unicode=false&Is_Flash=false&Message=Your%20deposit%20for%20booking%20ID%20${
        //   "PDA-EVENT-" + updatedata.id
        // }%20on%20${
        //   updatedata.daily_shop.name
        // }%20is%20confirmed.%20Booking%20ID%3A%20${
        //   "PDA-EVENT-" + updatedata.id
        // }.%20%E2%80%93DNHPDA&MobileNumbers=91${
        //   updatedata.user.contactone
        // }&ApiKey=rL56LBkGeOa1MKFm5SrSKtz%2Bq55zMVdxk5PNvQkg2nY%3D&ClientId=ebff4d6c-072b-4342-b71f-dcca677713f8`;

        // const message_response2 = await fetch(RentIsPaid2, {
        //   method: "GET",
        //   headers: {
        //     "Content-Type": "application/json",
        //   },
        // });
      }

      if (!response.headersSent) {
        const htmlcode = renderReceiptHtml({
          statusTitle: "Transaction Successful",
          statusTone: "success",
          message: "Your payment has been received successfully.",
          amount: result.amount,
          redirectId: challanid ? parseInt(challanid) : 0,
          enableReturnSmsButton: type == "RETURN",
        });

        response.writeHeader(200, { "Content-Type": "text/html" });
        response.write(htmlcode);
        response.end();
      }
    } else {
      await markIntent("FAILED", "Gateway returned non-success status.");

      // Get original challan
      const originalChallan = await prisma.challan.findFirst({
        where: {
          dvatid: dvatid ? parseInt(dvatid) : 0,
          id: challanid ? parseInt(challanid) : 0,
          deletedAt: null,
          deletedById: null,
        },
      });

      // Create new challan with same data
      let redirectChallanId = challanid ? parseInt(challanid) : 0;
      if (originalChallan) {
        const createdChallan = await prisma.challan.create({
          data: {
            dvatid: originalChallan.dvatid,
            cpin: originalChallan.cpin,
            returnid: originalChallan.returnid,
            vat: originalChallan.vat,
            latefees: originalChallan.latefees,
            interest: originalChallan.interest,
            others: originalChallan.others,
            penalty: originalChallan.penalty,
            createdById: originalChallan.createdById,
            expire_date: originalChallan.expire_date,
            total_tax_amount: originalChallan.total_tax_amount,
            reason: "MONTHLYPAYMENT",
            paymentstatus: "CREATED",
            transaction_date: new Date().toISOString(),
            paymentmode: "ONLINE",
            bank_name: originalChallan.bank_name,
            remark: originalChallan.remark,
          },
        });
        redirectChallanId = createdChallan.id;
      }

      // Update original challan
      await prisma.challan.update({
        where: {
          id: challanid ? parseInt(challanid) : 0,
        },
        data: {
          paymentstatus: "FAILED",
          order_status: result.order_status,
          deletedAt: new Date().toISOString(),
          deletedById: 1,
        },
      });

      const htmlcode = renderReceiptHtml({
        statusTitle: "Transaction Failed",
        statusTone: "failed",
        message: "Payment could not be completed. Please try again.",
        amount: result.amount,
        redirectId: redirectChallanId,
      });
      response.writeHeader(200, { "Content-Type": "text/html" });
      response.write(htmlcode);
      response.end();
    }
  });
};
