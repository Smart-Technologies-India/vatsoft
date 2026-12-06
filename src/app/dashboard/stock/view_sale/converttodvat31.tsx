import { Modal } from "antd";

import ConvertDvat31 from "@/action/stock/convertdvat31";
import { toast } from "react-toastify";
import { useEffect, useRef, useState } from "react";
import { dvat04 } from "@prisma/client";
import { useRouter } from "next/navigation";
import ServerTime from "@/action/servertime";
import { GroupedDailySale } from "@/action/stock/getuserdailysale";

interface ConvertToDvat31Props {
  dvatdata: dvat04;
  dateFilter: {
    startDate: string;
    endDate: string;
  };
  dailySale: GroupedDailySale[];
  isModalOpen: boolean;
  setIsModalOpen: (isOpen: boolean) => void;
}

const ConvertToDvat31 = (props: ConvertToDvat31Props) => {
  const { dvatdata, dateFilter, dailySale, isModalOpen, setIsModalOpen } =
    props;
  const router = useRouter();

  const [isSalesConfirmed, setIsSalesConfirmed] = useState(false);
  const [isFinalizingSales, setIsFinalizingSales] = useState(false);
  const [finalizeProgress, setFinalizeProgress] = useState<{
    percent: number;
    statusText: string;
  }>({
    percent: 0,
    statusText: "Waiting...",
  });

  const progressSimulationRef = useRef<ReturnType<typeof setInterval> | null>(
    null,
  );

  const canGenerateDvat31 = (): { allowed: boolean; message?: string } => {
    const today = toDateOnly(ServerTime().data as Date);
    const periodDate = getApplicablePeriodDate();
    const filingFrequency = dvatdata?.frequencyFilings?.toUpperCase();

    if (!periodDate) {
      return {
        allowed: false,
        message: "No eligible sale records found for generation.",
      };
    }

    const dueDate =
      filingFrequency === "QUARTERLY"
        ? getQuarterlyDueDate(periodDate)
        : getMonthlyDueDate(periodDate);

    if (today >= dueDate) {
      return { allowed: true };
    }

    return {
      allowed: false,
      message: `Returns for a tax period shall be available for generation only on or after the 5th day of the month succeeding the applicable tax period. Next allowed date is ${formatEligibilityDate(dueDate)}.`,
    };
  };

  const Convertto31 = async () => {
    if (!dvatdata) {
      return toast.error("DVAT not found.");
    }

    const eligibility = canGenerateDvat31();
    if (!eligibility.allowed) {
      return toast.error(eligibility.message);
    }

    setIsFinalizingSales(true);
    setFinalizeProgress({
      percent: 0,
      statusText: "Starting batch upload...",
    });

    try {
      // Simulate progress updates every 500ms until conversion completes
      let currentPercent = 0;
      progressSimulationRef.current = setInterval(() => {
        // Increment by ~5% each interval, but stop at 90%
        currentPercent = Math.min(currentPercent + 5, 90);
        setFinalizeProgress({
          percent: currentPercent,
          statusText: `Processing records... ${currentPercent}%`,
        });
      }, 500);

      const response = await ConvertDvat31({
        dvatid: dvatdata.id,
        startDate: dateFilter.startDate,
        endDate: dateFilter.endDate,
      });

      // Stop simulation and show 100%
      if (progressSimulationRef.current) {
        clearInterval(progressSimulationRef.current);
        progressSimulationRef.current = null;
      }

      if (response.status && response.data) {
        setFinalizeProgress({
          percent: 100,
          statusText: "Upload completed successfully.",
        });
        toast.success(response.message);
      } else {
        toast.error(response.message);
      }
    } catch (error) {
      toast.error("An error occurred during conversion.");
    } finally {
      if (progressSimulationRef.current) {
        clearInterval(progressSimulationRef.current);
        progressSimulationRef.current = null;
      }
      setIsFinalizingSales(false);
      router.refresh();
    }
  };

  useEffect(() => {
    return () => {
      if (progressSimulationRef.current) {
        clearInterval(progressSimulationRef.current);
      }
    };
  }, []);

  //   ----------- utils functions start here -----------------------
  const formatEligibilityDate = (date: Date): string => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const toDateOnly = (date: Date): Date =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate());

  const getApplicablePeriodDate = (): Date | null => {
    if (dailySale.length === 0) {
      return null;
    }

    return dailySale.reduce(
      (minDate, group) =>
        group.invoice_date < minDate ? group.invoice_date : minDate,
      dailySale[0].invoice_date,
    );
  };

  const getMonthlyDueDate = (periodDate: Date): Date =>
    new Date(periodDate.getFullYear(), periodDate.getMonth() + 1, 5);

  const getQuarterlyDueDate = (periodDate: Date): Date => {
    const month = periodDate.getMonth();
    const year = periodDate.getFullYear();

    if (month <= 2) {
      return new Date(year, 3, 5); // Jan-Mar -> 5 Apr
    }
    if (month <= 5) {
      return new Date(year, 6, 5); // Apr-Jun -> 5 Jul
    }
    if (month <= 8) {
      return new Date(year, 9, 5); // Jul-Sep -> 5 Oct
    }
    return new Date(year + 1, 0, 5); // Oct-Dec -> 5 Jan (next year)
  };
  // ------------- utils functiosn end here ------------------------

  return (
    <>
      <Modal
        title={
          <div className="text-rose-600 font-semibold text-base">
            ⚠️ IMPORTANT NOTICE – SALES DATA FINALIZATION
          </div>
        }
        open={isModalOpen}
        onOk={Convertto31}
        onCancel={() => {
          if (isFinalizingSales) return;
          setIsModalOpen(false);
          setIsSalesConfirmed(false);
        }}
        okText="Finalize Sales Data"
        cancelText="Cancel"
        okButtonProps={{
          disabled: !isSalesConfirmed || isFinalizingSales,
          danger: true,
          loading: isFinalizingSales,
        }}
        cancelButtonProps={{ disabled: isFinalizingSales }}
        mask={{
          closable: !isFinalizingSales,
        }}
        closable={!isFinalizingSales}
        width={600}
      >
        <div className="py-3 space-y-4">
          <p className="text-sm text-gray-700">
            You are about to <strong>finalize all Sales entries</strong> for the
            selected tax period.
          </p>

          <p className="text-sm text-gray-700">
            Please ensure that all Sales invoices and transaction details have
            been entered correctly and verified carefully.
          </p>

          <div className="bg-amber-50 border-l-4 border-amber-500 p-3 rounded">
            <p className="text-sm font-semibold text-amber-800 mb-2">
              After clicking &quot;Finalize Sales Data&quot;:
            </p>
            <ul className="text-sm text-amber-900 space-y-1">
              <li>❌ No new Sales entries can be added.</li>
              <li>❌ Existing Sales entries cannot be edited.</li>
              <li>❌ Existing Sales entries cannot be deleted.</li>
              <li>❌ This action cannot be reversed through the system.</li>
            </ul>
          </div>

          <p className="text-sm text-gray-700 font-medium">
            This action should be performed only after completing and verifying
            all Sales transactions for the tax period.
          </p>

          {/* <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded">
            <p className="text-sm text-blue-900">
              Large uploads are processed in batches of 100 records to avoid
              timeout issues. For around 10,000 records, this may take
              approximately 2 to 4 minutes. Please wait until processing is
              complete.
            </p>
          </div> */}

          {isFinalizingSales && (
            <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded">
              <p className="text-sm font-medium text-amber-800">
                Finalization in progress...
              </p>
              <p className="text-xs text-amber-700 mt-1">
                Uploading and updating records in chunks. Do not close or
                refresh this page.
              </p>
              <div className="mt-3 rounded border border-amber-200 bg-white p-2.5">
                <p className="text-xs text-slate-700">
                  Status: {finalizeProgress.statusText}
                </p>
                <div className="mt-2 h-2 w-full overflow-hidden rounded bg-slate-200">
                  <div
                    className="h-full bg-blue-500 transition-all duration-300"
                    style={{ width: `${finalizeProgress.percent}%` }}
                  />
                </div>
                <p className="text-xs text-slate-700 mt-1 font-medium">
                  Progress: {finalizeProgress.percent}%
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 p-3 bg-gray-50 border border-gray-300 rounded">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isSalesConfirmed}
                onChange={(e) => setIsSalesConfirmed(e.target.checked)}
                disabled={isFinalizingSales}
                className="mt-1 h-4 w-4 cursor-pointer"
              />
              <span className="text-sm text-gray-800">
                I confirm that all Sales entries have been reviewed and
                verified. I understand that once finalized, no further
                additions, modifications, or deletions will be permitted.
              </span>
            </label>
          </div>
        </div>
      </Modal>
    </>
  );
};

export default ConvertToDvat31;
