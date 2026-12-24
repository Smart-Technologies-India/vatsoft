/* eslint-disable react-hooks/exhaustive-deps */
"use client";
import getPdfReturn from "@/action/return/getpdfreturn";
import { encryptURLData, formatDateTime, formateDate } from "@/utils/methods";
import {
  challan,
  dvat04,
  Quarter,
  registration,
  returns_01,
  returns_entry,
  user,
} from "@prisma/client";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Modal } from "antd";
import { toast } from "react-toastify";
import CheckPayment from "@/action/return/checkpayment";
import CheckLastPayment from "@/action/return/checklastpayment";
import GetUser from "@/action/user/getuser";
import { getAuthenticatedUserId } from "@/action/auth/getuserid";

import TurnOver from "@/components/dvatreturn/1_turnver";
import R1TurnOverOfPurchase from "@/components/dvatreturn/2_turnoverofpurchase";
import NetTax from "@/components/dvatreturn/3_nettax";
import THEBALANCE1 from "@/components/dvatreturn/4_thebalance1";
import THEBALANCE2 from "@/components/dvatreturn/5_thebalance2";
import InterStateTrade from "@/components/dvatreturn/6_interstatetrade";
import S1_1Adjustment from "@/components/dvatreturn/7_s1adjustment";
import S2AdjustmentOfTax from "@/components/dvatreturn/8_s2adjustment";
import CentralSales from "@/components/dvatreturn/9_centralsales";
import FORM_DVAT_16 from "@/components/dvatreturn/10_fromdvat16";
import AddPaymentSubmit from "@/action/return/addpaymentsubmit";
import {
  CentralSalesCalculation,
  NetTaxCalculation,
  R4Turnover,
  R5Turnover,
  TheBalance,
} from "@/components/dvatreturn/vatcalculation";
import GetReturnChallans from "@/action/return/getreturnchallans";
import ServerTime from "@/action/servertime";

const Dvat16ReturnPreview = () => {
  const router = useRouter();

  const { id } = useParams<{ id: string | string[] }>();

  const [isDownload, setDownload] = useState<boolean>(false);

  const [return01, setReturn01] = useState<
    (returns_01 & { dvat04: dvat04 & { registration: registration[] } }) | null
  >();

  const [quarterlyReturns, setQuarterlyReturns] = useState<
    (returns_01 & { dvat04: dvat04 & { registration: registration[] } })[]
  >([]);
  const [returns_entryData, serReturns_entryData] = useState<returns_entry[]>();
  const [paidChallans, setPaidChallans] = useState<challan[]>([]);
  const [payment, setPayment] = useState<boolean>(false);
  const [paymentSubmitBox, setPaymentSubmitBox] = useState<boolean>(false);
  const searchparam = useSearchParams();
  const [user, setUser] = useState<user | null>();

  const [lastmonthdue, setLastMonthDue] = useState<string>("0");
  const [lastmonthcash, setLastMonthCash] = useState<string>("0");

  const getQuarterForMonth = (month: string): Quarter | undefined => {
    const monthToQuarterMap: { [key: string]: Quarter } = {
      January: Quarter.QUARTER4,
      February: Quarter.QUARTER4,
      March: Quarter.QUARTER4,
      April: Quarter.QUARTER1,
      May: Quarter.QUARTER1,
      June: Quarter.QUARTER1,
      July: Quarter.QUARTER2,
      August: Quarter.QUARTER2,
      September: Quarter.QUARTER2,
      October: Quarter.QUARTER3,
      November: Quarter.QUARTER3,
      December: Quarter.QUARTER3,
    };

    return monthToQuarterMap[month] || undefined;
  };

  const getQuarterMonths = (selectedQuarter: Quarter): string[] => {
    const quarterMonthsMap: Record<Quarter, string[]> = {
      QUARTER1: ["April", "May", "June"],
      QUARTER2: ["July", "August", "September"],
      QUARTER3: ["October", "November", "December"],
      QUARTER4: ["January", "February", "March"],
    };

    return quarterMonthsMap[selectedQuarter] ?? [];
  };

  const getNewYear = (year: string, month: string): string => {
    if (["January", "February", "March"].includes(month)) {
      return (parseInt(year) + 1).toString();
    }
    return year;
  };

  useEffect(() => {
    const init = async () => {
      const authResponse = await getAuthenticatedUserId();
      if (!authResponse.status || !authResponse.data) {
        toast.error(authResponse.message);
        return router.push("/");
      }
      // setCurrentUserId(authResponse.data);
      const user_response = await GetUser({
        id: authResponse.data,
      });
      if (user_response.status && user_response.data) {
        setUser(user_response.data);
      }
      const year: string = searchparam.get("year") ?? "";
      const month: string = searchparam.get("month") ?? "";

      const returnformsresponse = await getPdfReturn({
        year: year,
        month: month,
      });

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

      let isQuarterlyFiling = false;

      if (returnformsresponse.status && returnformsresponse.data) {
        const selectedReturn = returnformsresponse.data.returns_01;
        let mergedEntries: returns_entry[] = [
          ...returnformsresponse.data.returns_entry,
        ];

        const challanResponse = await GetReturnChallans({
          returnId: selectedReturn.id,
        });

        if (challanResponse.status && challanResponse.data) {
          setPaidChallans(challanResponse.data);
        } else {
          setPaidChallans([]);
        }

        isQuarterlyFiling =
          selectedReturn?.status === "PAID"
            ? (selectedReturn?.is_quarterly ?? false)
            : selectedReturn.dvat04?.frequencyFilings === "QUARTERLY";

        let allQuarterlyReturns: (returns_01 & {
          dvat04: dvat04 & { registration: registration[] };
        })[] = [selectedReturn];

        if (isQuarterlyFiling) {
          const effectiveQuarter = getQuarterForMonth(month);
          const quarterMonths = effectiveQuarter
            ? getQuarterMonths(effectiveQuarter)
            : [];

          // Fetch all quarterly months including the current month
          const quarterResponses = await Promise.all(
            quarterMonths.map((quarterMonth) =>
              getPdfReturn({
                year: getNewYear(year, quarterMonth),
                month: quarterMonth,
              }),
            ),
          );

          // Reset to empty and rebuild with all quarter months in order
          allQuarterlyReturns = [];
          mergedEntries = [];

          quarterResponses.forEach((quarterResponse: any) => {
            if (quarterResponse.status && quarterResponse.data) {
              if (quarterResponse.data.returns_01.month === month) {
                // This is the current selected month, use as primary return
                mergedEntries = [
                  ...quarterResponse.data.returns_entry,
                  ...mergedEntries,
                ];
              } else {
                // Other quarter months
                mergedEntries.push(...quarterResponse.data.returns_entry);
              }
              allQuarterlyReturns.push(quarterResponse.data.returns_01);
            }
          });

          // If no quarterly returns were found, fallback to selected return
          if (allQuarterlyReturns.length === 0) {
            allQuarterlyReturns = [selectedReturn];
          }
        }

        setReturn01(selectedReturn);
        setQuarterlyReturns(allQuarterlyReturns);
        serReturns_entryData(mergedEntries);

        const payment_response = await CheckPayment({
          id: selectedReturn.id,
        });
        if (payment_response.status && payment_response.data) {
          setPayment(payment_response.data);
        }
      } else {
        setReturn01(null);
        setQuarterlyReturns([]);
        serReturns_entryData([]);
        // setAllNil(false);
        setPaidChallans([]);
      }

      const currentMonthIndex = monthNames.indexOf(month);

      if (currentMonthIndex === -1) {
      } else {
        let lastMonth: string;
        let fetchYear: string = year;

        if (isQuarterlyFiling) {
          // For quarterly filing, fetch the last month of the previous quarter
          const currentQuarter = getQuarterForMonth(month);
          const quarterMonthsMap: Record<Quarter, string> = {
            QUARTER1: "March",
            QUARTER2: "June",
            QUARTER3: "September",
            QUARTER4: "December",
          };
          lastMonth = quarterMonthsMap[currentQuarter!];

          // If fetching March and current year starts in April, year stays same
          // If fetching December and current month is Jan-Mar, year decreases
          if (
            lastMonth === "December" &&
            ["January", "February", "March"].includes(month)
          ) {
            fetchYear = (parseInt(year) - 1).toString();
          }
        } else {
          // For monthly filing, fetch the previous month
          const lastMonthIndex = (currentMonthIndex - 1 + 12) % 12;
          lastMonth = monthNames[lastMonthIndex];

          if (month === "January") {
            fetchYear = (parseInt(year) - 1).toString();
          }
        }

        const lastmonthdata = await getPdfReturn({
          year: fetchYear,
          month: lastMonth,
        });

        if (lastmonthdata.status && lastmonthdata.data) {
          setLastMonthDue(lastmonthdata.data.returns_01.pending_payment ?? "0");
          setLastMonthCash(lastmonthdata.data.returns_01.cash_payment ?? "0");
        }
      }
    };
    init();
  }, [searchparam]);

  const getTaxPeriod = (): string => {
    const year: string = searchparam.get("year") ?? "";
    const isQuarterly =
      return01?.status === "PAID"
        ? return01?.is_quarterly
        : return01?.dvat04.frequencyFilings == "QUARTERLY";

    if (isQuarterly) {
      switch (searchparam.get("month") ?? "") {
        case "June":
          return `April (${year}) - June (${year})`;
        case "September":
          return `July (${year}) - September (${year})`;
        case "December":
          return `October (${year}) - December (${year})`;
        case "March":
          return `January (${year}) - March (${year})`;
        default:
          return `April (${year}) - June (${year})`;
      }
    } else {
      return searchparam.get("month") ?? "";
    }
  };

  const isQuarterlyReturn = (returnData = return01): boolean => {
    if (!returnData) return false;
    if (returnData.status === "PAID") {
      return returnData.is_quarterly ?? false;
    }
    return returnData.dvat04.frequencyFilings === "QUARTERLY" || false;
  };

  const get_rr_number = (): string => {
    const rr_no = return01?.dvat04.tinNumber?.toString().slice(-4);
    const today = ServerTime().data as Date;
    const month = ("0" + (today.getMonth() + 1)).slice(-2);
    const day = ("0" + today.getDate()).slice(-2);
    const return_id = parseInt(return01?.id.toString() ?? "0") + 4000;

    return `${rr_no}${month}${day}${return_id}`;
  };

  const onSubmitPayment = async () => {
    if (return01 == null) return toast.error("There is not return from here");

    const lastPayment = await CheckLastPayment({
      id: return01.id,
    });

    if (!lastPayment.status) {
      toast.error(lastPayment.message);
      setPaymentSubmitBox(false);
      return;
    }

    if (lastPayment.data == false) {
      toast.error(lastPayment.message);
      setPaymentSubmitBox(false);
      return;
    }

    const thebalance = new TheBalance(
      returns_entryData ?? [],
      paidChallans,
      return01,
      parseFloat(lastmonthdue),
      parseFloat(lastmonthcash),
      isQuarterlyReturn(),
      return01.dvat04.frequencyFilings,
      return01.dvat04.commodity ?? "OTHER",
    );
    const netTaxCalculation = new NetTaxCalculation(
      returns_entryData ?? [],
      paidChallans,
      return01,
      parseFloat(lastmonthdue),
      parseFloat(lastmonthcash),
      isQuarterlyReturn(),
      return01.dvat04.frequencyFilings,
      return01.dvat04.commodity ?? "OTHER",
    );

    const r4Turnover = new R4Turnover(
      returns_entryData ?? [],
      parseFloat(lastmonthcash),
    );

    const r5Turnover = new R5Turnover(
      returns_entryData ?? [],
      parseFloat(lastmonthdue),
      return01,
      return01.dvat04.frequencyFilings,
      return01.dvat04.commodity ?? "OTHER",
    );

    const is_manufacturing = ["MANUFACTURER", "WHOLESALER"].includes(
      return01.dvat04.commodity ?? "",
    );

    const year = return01.year;
    const month = return01.month;

    // Check if return month/year is more than November 2026
    const monthOrder = [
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
    const currentMonthIndex = monthOrder.indexOf(month ?? "");
    const novemberIndex = monthOrder.indexOf("October");

    const isAfterNovember2026 =
      year > "2026" || (year === "2026" && currentMonthIndex > novemberIndex);

    const tax_credit =
      is_manufacturing && isAfterNovember2026 ? r5Turnover.get5_4() : 0;

    const pending_cash = thebalance.excess_cash_payment();
    const pending_payment = thebalance.balance_carried_forward();

    // const penalty = isNegative(lateFees) ? 0 : lateFees;
    // const interest = isNegative(getR6_2a()) ? 0 : getR6_2a();
    // const vat = getR6_1();
    const penalty = netTaxCalculation.getPenalty();
    const interest = netTaxCalculation.getInterest();
    const vat = netTaxCalculation.getR6_1();
    // Generate RR number once to use for all returns
    const rrNumber = get_rr_number();

    // For quarterly filing, update all 3 returns; for monthly, update only the selected return
    const returnsToUpdate = isQuarterlyReturn() ? quarterlyReturns : [return01];

    try {
      // Determine the last month of the quarter
      const effectiveQuarter = getQuarterForMonth(return01.month ?? "");
      const quarterlyFilingMonths =
        isQuarterlyReturn() && effectiveQuarter
          ? getQuarterMonths(effectiveQuarter)
          : [];
      const lastMonthOfQuarter =
        quarterlyFilingMonths[quarterlyFilingMonths.length - 1];

      for (let i = 0; i < returnsToUpdate.length; i++) {
        const returnToUpdate = returnsToUpdate[i];
        // Check if this return's month is the actual last month of the quarter
        const isLastReturn = isQuarterlyReturn()
          ? returnToUpdate.month === lastMonthOfQuarter
          : true;

        // For quarterly: use 0 values for first two returns, actual values for last return
        // For monthly: always use actual values
        const submitPenalty =
          isQuarterlyReturn() && !isLastReturn ? "0" : penalty.toFixed(2);
        const submitInterest =
          isQuarterlyReturn() && !isLastReturn ? "0" : interest.toFixed(2);
        const submitVat =
          isQuarterlyReturn() && !isLastReturn ? "0" : vat.toFixed(2);
        const submitTotal =
          isQuarterlyReturn() && !isLastReturn
            ? "0"
            : (vat + interest + penalty).toFixed(2);

        // Only create challan for the last return; for first 2 returns, only update with zero values
        if (isLastReturn || !isQuarterlyReturn()) {
          const response = await AddPaymentSubmit({
            id: returnToUpdate.id ?? 0,
            rr_number: rrNumber,
            pending_payment: pending_payment.toFixed(2),
            pending_cash: pending_cash.toFixed(2),
            penalty: submitPenalty,
            vatamount: submitVat,
            interestamount: submitInterest,
            totaltaxamount: submitTotal,
            tax_credit: tax_credit.toFixed(2),
            balance_forward: thebalance.posivite().toFixed(2),
            paid_challans: paidChallans
              .reduce(
                (acc, challan) => acc + parseInt(challan.total_tax_amount),
                0,
              )
              .toFixed(2),
            shortfall: (r4Turnover.get4_8() - r5Turnover.get5_4()).toFixed(2),
          });

          if (!response.status) {
            toast.error(response.message);
            setPaymentSubmitBox(false);
            return;
          }
        } else {
          const response = await AddPaymentSubmit({
            id: returnToUpdate.id,
            rr_number: rrNumber,
            pending_payment: "0",
            pending_cash: "0",
            penalty: "0",
            vatamount: "0",
            interestamount: "0",
            totaltaxamount: "0",
            tax_credit: "0",
            balance_forward: "0",
            paid_challans: "0",
            shortfall: "0",
          });

          if (!response.status) {
            toast.error(response.message);
            setPaymentSubmitBox(false);
            return;
          }
        }
      }

      toast.success("Return(s) submitted successfully");
      setPaymentSubmitBox(false);
      router.push(`/dashboard/returns/returns-dashboard`);
    } catch (error) {
      toast.error("Error submitting return(s)");
      setPaymentSubmitBox(false);
    }
  };

  const generatePDF = async (path: string) => {
    setDownload(true);
    try {
      const printUrlObject = new URL(path, window.location.origin);
      printUrlObject.searchParams.set("sidebar", "no");
      const printUrl = printUrlObject.toString();
      const printWindow = window.open(printUrl, "_blank");

      if (!printWindow) {
        setDownload(false);
        toast.error("Popup blocked. Please allow popups and try again.");
        return;
      }

      let hasTriggered = false;
      const openPrintDialog = () => {
        if (hasTriggered) return;
        hasTriggered = true;
        try {
          printWindow.focus();
          printWindow.print();
        } finally {
          setDownload(false);
        }
      };

      // Trigger print once the page is loaded.
      printWindow.onload = () => {
        setTimeout(openPrintDialog, 1500);
      };

      // Fallback in case onload doesn't fire as expected.
      setTimeout(() => {
        if (!printWindow.closed) {
          openPrintDialog();
        }
      }, 3000);
    } catch (error) {
      setDownload(false);
      toast.error("Unable to download pdf try again.");
    }
  };

  const getButtonType = (): "submit" | "proceed" | "pay_challan" | null => {
    if (!return01) return null;

    const thebalance = new TheBalance(
      returns_entryData ?? [],
      paidChallans,
      return01,
      parseFloat(lastmonthdue),
      parseFloat(lastmonthcash),
      isQuarterlyReturn(),
      return01.dvat04.frequencyFilings,
      return01.dvat04.commodity ?? "OTHER",
    );
    const centralSales = new CentralSalesCalculation(
      returns_entryData ?? [],
      paidChallans,
      return01,
      parseFloat(lastmonthdue),
      parseFloat(lastmonthcash),
      isQuarterlyReturn(),
      return01.dvat04.frequencyFilings,
      return01.dvat04.commodity ?? "OTHER",
    );

    const value1 =
      thebalance.posivite() > 0 && thebalance.posivite() < 1
        ? 1
        : thebalance.posivite();
    const value2 =
      centralSales.netpayable() > 0 && centralSales.netpayable() < 1
        ? 1
        : centralSales.netpayable();

    // If value1 or value2 is exactly 1, show Pay Challan button
    if (value1 === 1 || value2 === 1) {
      return "pay_challan";
    }

    // If no payment needed, show Submit button
    if (value1 + value2 <= 0) {
      return "submit";
    }

    // If payment needed, show Proceed to Pay button
    return "proceed";
  };

  const showSubmitButton = (): boolean => {
    return getButtonType() === "submit";
  };

  return (
    <>
      {/* <DevTool control={control} /> */}

      <Modal
        title="Confirmation"
        open={paymentSubmitBox}
        footer={null}
        closeIcon={false}
      >
        <p>Are you sure you want to submit the return?</p>
        <div className="flex  gap-2 mt-2">
          <div className="grow"></div>
          <button
            className="py-1 rounded-md border px-4 text-sm text-gray-600"
            onClick={() => {
              setPaymentSubmitBox(false);
            }}
          >
            Close
          </button>
          <button
            onClick={onSubmitPayment}
            className="py-1 rounded-md bg-blue-500 px-4 text-sm text-white"
          >
            Submit
          </button>
        </div>
      </Modal>
      {return01 && (
        <section className="px-5 relative mainpdf" id="mainpdf">
          <main className="bg-white mt-6 p-4 w-full xl:w-5/6 mx-auto">
            {/* page 1 start here */}

            {/* header 1 start from here */}
            <div className="border border-black py-2 w-full">
              <h1 className="text-center text-sm  leading-3">
                Company Name : {return01?.dvat04.tradename}
              </h1>
              <p className="text-center text-xs  leading-4">
                TIN Number : {return01?.dvat04.tinNumber} Period (
                {return01?.month} {return01?.year})
              </p>
            </div>
            {/* header 2 start from here */}
            <div className="border border-black py-2 mt-4 w-5/6 mx-auto leading-3">
              <p className="text-center font-semibold text-xs leading-3">
                DEPARTMENT OF VALUE ADDED TAX
              </p>
              <p className="text-center font-semibold text-xs  leading-3">
                UT Administration of Dadra & Nagar Haveli and Daman & Diu
              </p>
              <p className="text-center font-semibold text-xs  leading-3">
                Form DVAT 16
              </p>
              <p className="text-center font-semibold text-xs  leading-3">
                (See Rule 28 and 29 of the Dadra & Nagar Haveli and Daman & Diu,
                Value Added Tax Rules, 2005)
              </p>
              <p className="text-center font-semibold text-xs  leading-3">
                Dadra & Nagar Haveli and Daman & Diu Value Added Tax Return
              </p>
            </div>
            {/* section 1 start here */}
            <table border={1} className="w-5/6 mx-auto mt-4">
              <tbody className="w-full">
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R1.1 Tax Period From {getTaxPeriod()}
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R1.2 RR No: {return01?.rr_number}
                  </td>
                </tr>
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R1.3 Return Type: {return01?.return_type}
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R1.4 Return Date:{" "}
                    {formateDate(new Date(return01?.filing_datetime!))}
                  </td>
                </tr>
              </tbody>
            </table>
            {/* section 2 start here  */}
            <table border={1} className="w-5/6 mx-auto mt-4">
              <tbody className="w-full">
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R2.1 Registration Certificate No.
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    {return01?.dvat04.tinNumber}
                  </td>
                </tr>
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R2.2.1 Name of Dealer
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    {return01?.dvat04.tradename}
                  </td>
                </tr>
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R2.2.2 Address of Dealer
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    {return01?.dvat04.address}
                  </td>
                </tr>
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    R2.3 Dealer Status
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    {return01?.dvat04
                      .constitutionOfBusiness!.split("_")
                      .join(" ")}
                  </td>
                </tr>
              </tbody>
            </table>
            {/* section 3 start here  */}
            <table border={1} className="w-5/6 mx-auto mt-4">
              <tbody className="w-full">
                <tr className="w-full">
                  <th className="border border-black px-2 leading-4 text-[0.6rem] w-[50%] font-semibold text-left">
                    R3 Description of top 3 items you deal in (In order of
                    volume of sales for the tax period. 1-highest volume to
                    3-lowest volume)
                  </th>
                </tr>
                <tr className="">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[50%]">
                    {/* CABLE FILLING COMPUND CABLE FLOODING COMPOUND MINERAL OIL
                    BASE OIL WAXES POLYMERS AND ADDITIVES SPECIALITY COMPOUND
                    ORANIC TITANATESORGANIC ENANELS */}
                    {return01.dvat04.descriptionOne
                      ? `${return01.dvat04.descriptionOne},`
                      : ""}
                    {return01.dvat04.descriptionTwo
                      ? `${return01.dvat04.descriptionTwo},`
                      : ""}
                    {return01.dvat04.descriptionThree
                      ? `${return01.dvat04.descriptionThree}.`
                      : ""}
                  </td>
                </tr>
              </tbody>
            </table>
            {/* section 4 start here */}
            <TurnOver
              returnsentrys={returns_entryData ?? []}
              lastMonthCash={lastmonthcash}
            />

            {/* section 5 start here */}
            <R1TurnOverOfPurchase
              returnsentrys={returns_entryData ?? []}
              lastMonthDue={lastmonthdue}
              return01={return01}
              frequencyFilings={return01?.dvat04?.frequencyFilings}
              commodity={return01.dvat04.commodity ?? "OTHER"}
            />
            {/* section 6 start here */}
            <NetTax
              returnsentrys={returns_entryData ?? []}
              return01={return01}
              lastMonthDue={lastmonthdue}
              isComp={isQuarterlyReturn()}
              paidChallans={paidChallans}
              challan_amount={paidChallans.reduce(
                (acc, entry) => acc + parseFloat(entry.total_tax_amount ?? "0"),
                0,
              )}
              lastMonthCash={lastmonthcash}
              frequencyFilings={return01.dvat04.frequencyFilings}
              commodity={return01.dvat04.commodity ?? "OTHER"}
            />
            {/* section 7 start here */}
            <THEBALANCE1
              returnsentrys={returns_entryData ?? []}
              return01={return01}
              lastMonthDue={lastmonthdue}
              lastMonthCash={lastmonthcash}
              isComp={isQuarterlyReturn()}
              paidChallans={paidChallans}
              frequencyFilings={return01.dvat04.frequencyFilings}
              commodity={return01.dvat04.commodity ?? "OTHER"}
            />

            {/* section 8 start here */}
            <THEBALANCE2
              returnsentrys={returns_entryData ?? []}
              return01={return01}
              lastMonthDue={lastmonthdue}
              lastMonthCash={lastmonthcash}
              isComp={isQuarterlyReturn()}
              paidChallans={paidChallans}
              frequencyFilings={return01.dvat04.frequencyFilings}
              commodity={return01.dvat04.commodity ?? "OTHER"}
            />

            {/* section 9 start here */}

            <InterStateTrade returnsentrys={returns_entryData ?? []} />
            {/* page 1 end here */}

            {/* page 2 start here */}
            {/* section 10 start here */}
            <S1_1Adjustment
              returnsentrys={returns_entryData ?? []}
              lastMonthCash={lastmonthcash}
            />
            <S2AdjustmentOfTax
              returnsentrys={returns_entryData ?? []}
              lastMonthDue={lastmonthdue}
              return01={return01}
              frequencyFilings={return01?.dvat04?.frequencyFilings}
              commodity={return01.dvat04.commodity ?? "OTHER"}
            />
            {/* page 2 end here */}

            {/* page 3 start from here */}
            <CentralSales
              returnsentrys={returns_entryData ?? []}
              return01={return01}
              lastMonthDue={lastmonthdue}
              lastMonthCash={lastmonthcash}
              isComp={isQuarterlyReturn()}
              paidChallans={paidChallans}
              frequencyFilings={return01?.dvat04?.frequencyFilings}
              commodity={return01.dvat04.commodity ?? "OTHER"}
              challan_amount={paidChallans.reduce(
                (acc, entry) => acc + parseFloat(entry.total_tax_amount ?? "0"),
                0,
              )}
            />

            <table border={1} className="w-5/6 mx-auto mt-4">
              <tbody className="w-full">
                <tr className="w-full">
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[20%]">
                    Note
                  </td>
                  <td className="border border-black px-2 leading-4 text-[0.6rem] w-[80%]"></td>
                </tr>
              </tbody>
            </table>
            <FORM_DVAT_16 returnsentrys={returns_entryData ?? []} />
            {paidChallans.length > 0 && (
              <>
                <h1 className="text-center font-semibold text-sm mt-4">
                  Payment Details
                </h1>
                <table border={1} className="w-5/6 mx-auto mt-2">
                  <thead className="w-full">
                    <tr className="w-full">
                      <th className="border border-black px-2 leading-4 text-[0.6rem] w-[20%] text-left">
                        Payment Mode
                      </th>
                      <th className="border border-black px-2 leading-4 text-[0.6rem] w-[20%] text-left">
                        Ref. No
                      </th>
                      <th className="border border-black px-2 leading-4 text-[0.6rem] w-[20%] text-left">
                        Payment Date
                      </th>
                      <th className="border border-black px-2 leading-4 text-[0.6rem] w-[20%] text-left">
                        Bank Name
                      </th>
                      <th className="border border-black px-2 leading-4 text-[0.6rem] w-[20%] text-left">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="w-full">
                    {paidChallans.map((entry: challan) => (
                      <tr className="w-full" key={entry.id}>
                        <td className="border border-black px-2 leading-4 text-[0.6rem]">
                          {entry.paymentmode ?? "-"}
                        </td>
                        <td className="border border-black px-2 leading-4 text-[0.6rem]">
                          {entry.track_id ??
                            entry.order_id ??
                            entry.cpin ??
                            "-"}
                        </td>
                        <td className="border border-black px-2 leading-4 text-[0.6rem]">
                          {entry.transaction_date
                            ? formatDateTime(new Date(entry.transaction_date))
                            : "-"}
                        </td>
                        <td className="border border-black px-2 leading-4 text-[0.6rem]">
                          {entry.bank_name ?? "-"}
                        </td>
                        <td className="border border-black px-2 leading-4 text-[0.6rem]">
                          {entry.total_tax_amount ?? "0"}
                        </td>
                      </tr>
                    ))}
                    <tr className="w-full">
                      <td className="border border-black px-2 leading-4 text-[0.6rem]">
                        Total Challan:{" "}
                      </td>
                      <td className="border border-black px-2 leading-4 text-[0.6rem]">
                        {paidChallans.length}
                      </td>
                     <td className="border border-black px-2 leading-4 text-[0.6rem]"
                      ></td>
                      <td className="border border-black px-2 leading-4 text-[0.6rem]">
                        Total Amount
                      </td>
                      <td className="border border-black px-2 leading-4 text-[0.6rem]">
                        {paidChallans.reduce(
                          (total, entry) =>
                            total + (Number(entry.total_tax_amount ?? 0) || 0),
                          0,
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            )}
          </main>
          <div className="h-20"></div>
          <div className="p-2 shadow bg-white fixed bottom-0 right-0 flex gap-4 items-center hidden-print">
            {!["USER"].includes(user?.role!) && (
              <>
                <Button
                  type="primary"
                  onClick={() =>
                    router.push(
                      `/dashboard/returns/department-dvat24?returnid=${encryptURLData(
                        return01.id.toString(),
                      )}&tin=${encryptURLData(
                        return01.dvat04.tinNumber
                          ? return01.dvat04.tinNumber.toString()
                          : "",
                      )}`,
                    )
                  }
                >
                  DVAT24
                </Button>
                <Button
                  type="primary"
                  onClick={() =>
                    router.push(
                      `/dashboard/returns/department-dvat24a?returnid=${encryptURLData(
                        return01.id.toString(),
                      )}&tin=${encryptURLData(
                        return01.dvat04.tinNumber
                          ? return01.dvat04.tinNumber.toString()
                          : "",
                      )}`,
                    )
                  }
                >
                  DVAT24A
                </Button>
              </>
            )}

            {/* <Button onClick={() => router.back()}>Back</Button> */}
            <Button
              type="primary"
              onClick={async (e) => {
                e.preventDefault();

                const year: string = searchparam.get("year") ?? "";
                const month: string = searchparam.get("month") ?? "";
                const quarter: string = searchparam.get("quarter") ?? "";

                if (!year || !month || !quarter) {
                  toast.error(
                    "Year, Month, and Quarter are required to generate PDF.",
                  );
                  return;
                }
                await generatePDF(
                  `/dashboard/returns/returns-dashboard/preview/${encryptURLData(
                    "1",
                  )}/${encryptURLData(
                    return01.dvat04Id.toString(),
                  )}?year=${year}&quarter=${quarter}&month=${month}&sidebar=no`,
                );
              }}
              disabled={isDownload}
            >
              {isDownload ? "Downloading..." : "Download"}
            </Button>

            {!payment && (
              <>
                {getButtonType() === "submit" && (
                  <Button
                    type="primary"
                    onClick={() => {
                      setPaymentSubmitBox(true);
                    }}
                  >
                    Submit
                  </Button>
                )}
                {getButtonType() === "proceed" && (
                  <Button
                    type="primary"
                    onClick={async () => {
                      const lastPayment = await CheckLastPayment({
                        id: return01.id ?? 0,
                      });
                      if (!lastPayment.status) {
                        toast.error(lastPayment.message);
                        return;
                      }

                      if (lastPayment.data == false) {
                        toast.error(lastPayment.message);
                        return;
                      }
                      router.push(
                        `/dashboard/returns/returns-dashboard/preview/${encryptURLData(
                          return01.id.toString(),
                        )}/challan-payment?year=${searchparam.get("year")}&month=${searchparam.get(
                          "month",
                        )}`,
                      );
                    }}
                  >
                    Proceed to Pay
                  </Button>
                )}
                {getButtonType() === "pay_challan" && (
                  <Button
                    type="primary"
                    onClick={() => {
                      router.push(
                        `/dashboard/returns/returns-dashboard/pay_challan_one_rupee/${encryptURLData(
                          return01.id.toString(),
                        )}?year=${searchparam.get("year")}&month=${searchparam.get(
                          "month",
                        )}`,
                      );
                    }}
                  >
                    Pay Challan
                  </Button>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
};
export default Dvat16ReturnPreview;
