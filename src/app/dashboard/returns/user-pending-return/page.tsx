/* eslint-disable react-hooks/exhaustive-deps */
"use client";

import { capitalcase, formateDate } from "@/utils/methods";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AntDesignCheckOutlined,
  CarbonWarningSquare,
  Fa6RegularCalendarXmark,
  Fa6RegularHourglassHalf,
  MaterialSymbolsCalendarClockRounded,
  MaterialSymbolsDoNotDisturbOnOutline,
} from "@/components/icons";
import { dvat04, return_filing, user } from "@prisma/client";
import GetPendingReturn from "@/action/dvat/getpendingreturn";
import GetPendingChallan from "@/action/challan/getPendingChallan";
import GetReturnMonth from "@/action/dvat/getreturnmonth";
import GetUserDvat04 from "@/action/dvat/getuserdvat";
import GetUser from "@/action/user/getuser";
import { getAuthenticatedUserId } from "@/action/auth/getuserid";
import { toast } from "react-toastify";
import ServerTime from "@/action/servertime";

enum Status {
  INACTIVE,
  PENDING,
  PAID,
  DUE,
  LATE,
}

interface ItemsType {
  name: string;
  duedate?: Date | null;
  filing_date?: Date | null;
  filing_status: boolean;
  status: Status;
}

interface yearsDetails {
  year: number;
  rentdetails: ItemsType[];
  displayyear: string;
}

const ShopView = () => {
  const router = useRouter();
  const [current_user_id, setCurrentUserId] = useState<number>(0);

  const [isLoading, setIsLoading] = useState(true);

  const [user, setUser] = useState<user | null>();
  const [dvatData, setDvatData] = useState<dvat04 | null>(null);

  interface ResponseType {
    dvat04: dvat04;
    lastfiling: string;
    pending: number;
  }

  const [pendingreturn, setPendingReturn] = useState<ResponseType | null>(null);
  const [pendingchallan, setPendingChallan] = useState<{
    pending: number;
    count: number;
  }>({
    count: 0,
    pending: 0,
  });

  const [returndetails, setRetuirnsDetails] = useState<yearsDetails[]>([]);

  useEffect(() => {
    const init = async () => {
      const authResponse = await getAuthenticatedUserId();
      if (!authResponse.status || !authResponse.data) {
        toast.error(authResponse.message);
        return router.push("/");
      }

      setCurrentUserId(authResponse.data);
    };
    init();
  }, []);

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

  const setRentMonthDetails = (value: return_filing[]) => {
    const years: number[] = value.map((item) => parseInt(item.year));
    const uniqueyears: number[] = years.filter((value, index, self) => {
      return self.indexOf(value) === index;
    });

    const currentdate = ServerTime().data as Date;

    const monthdetails: yearsDetails[] = uniqueyears.map((year: number) => {
      const ret_filing: ItemsType[] = [];

      for (let i = 0; i < 12; i++) {
        const adjustedMonth = i % 12; // Ensures we wrap from April (3) to March (2)
        const displayYear = adjustedMonth < 3 ? year + 1 : year; // Adjust year for Jan-Mar
        const monthDate = new Date(displayYear, adjustedMonth, 1);

        const getdata: return_filing | undefined = value.find(
          (item: return_filing) =>
            item.year == year.toString() &&
            item.month == monthNames[adjustedMonth],
        );
        if (getdata) {
          ret_filing.push({
            name: monthDate.toLocaleString("default", { month: "long" }),
            duedate: getdata.due_date,
            filing_date: getdata.filing_date,
            filing_status: getdata.filing_status,
            status: getdata.filing_status
              ? getdata.due_date! > getdata.filing_date!
                ? Status.PAID
                : Status.LATE
              : getdata.due_date! < currentdate
                ? Status.PENDING
                : Status.DUE,
          });
        } else {
          ret_filing.push({
            name: monthDate.toLocaleString("default", { month: "long" }),
            filing_status: false,
            status: Status.INACTIVE,
          });
        }
      }

      const displayyear = `${year}-${(year + 1).toString().slice(-2)}`;

      return {
        year: year,
        rentdetails: ret_filing,
        displayyear: displayyear,
      };
    });

    setRetuirnsDetails(monthdetails);
  };

  useEffect(() => {
    const init = async () => {
      setIsLoading(true);

      const dvat_response = await GetUserDvat04();

      if (dvat_response.status && dvat_response.data) {
        setDvatData(dvat_response.data);

        const user_response = await GetUser({
          id: current_user_id,
        });
        if (user_response.status && user_response.data) {
          setUser(user_response.data);
        }

        const pendingreturn_response = await GetPendingReturn({
          dvatid: dvat_response.data.id,
        });
        if (pendingreturn_response.status && pendingreturn_response.data) {
          setPendingReturn(pendingreturn_response.data);
        }

        const pendingchallan_response = await GetPendingChallan({
          dvatid: dvat_response.data.id,
        });
        if (pendingchallan_response.status && pendingchallan_response.data) {
          setPendingChallan(pendingchallan_response.data);
        }

        const returnmonth_response = await GetReturnMonth({
          dvatid: dvat_response.data.id,
        });
        if (returnmonth_response.status && returnmonth_response.data) {
          setRentMonthDetails(returnmonth_response.data);
        }
      }

      setIsLoading(false);
    };
    init();
  }, [current_user_id]);

  if (isLoading)
    return (
      <div className="h-screen w-full grid place-items-center text-2xl text-gray-600 bg-gray-50">
        Loading...
      </div>
    );

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Dealer Details Card */}
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="flex gap-2 px-4 py-3 border-b border-gray-200 bg-gray-50 rounded-t-lg">
            <p className="text-base font-semibold text-gray-900">
              Dealer Details
            </p>
          </div>

          <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <p className="text-xs text-gray-500 leading-4">
              TIN Number <br />
              <span className="text-sm text-gray-900 font-medium">
                {dvatData?.tinNumber}
              </span>
            </p>
            <p className="text-xs text-gray-500 leading-4">
              Applicant Name <br />
              <span className="text-sm text-gray-900 font-medium">
                {user?.firstName} {user?.lastName}
              </span>
            </p>
          </div>
          <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <p className="text-xs text-gray-500 leading-4">
              Trade Name
              <br />
              <span className="text-sm text-gray-900 font-medium">
                {dvatData?.tradename}
              </span>
            </p>
            <p className="text-xs text-gray-500 leading-4">
              Constitution
              <br />
              <span className="text-sm text-gray-900 font-medium">
                {capitalcase(dvatData?.constitutionOfBusiness!)}
              </span>
            </p>
            <p className="text-xs text-gray-500 leading-4">
              Commodity
              <br />
              <span className="text-sm text-gray-900 font-medium">
                {dvatData?.commodity === "FUEL" ? "Fuel" : "Liquor"}
              </span>
            </p>
            <p className="text-xs text-gray-500 leading-4">
              Scheme <br />
              <span className="text-sm text-gray-900 font-medium">
                {dvatData?.compositionScheme ? "COMP" : "REG"}
              </span>
            </p>
          </div>
        </div>

        {/* Return Details Card */}
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="border-b border-gray-200 bg-gray-50 rounded-t-lg flex items-center px-4 py-3 gap-2">
            <p className="text-base font-semibold text-gray-900">
              Return Details
            </p>
          </div>
          <div className="px-4 py-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <p className="text-xs text-gray-500 leading-4">
                VAT Liable Date <br />
                <span className="text-sm text-gray-900 font-medium">
                  {formateDate(dvatData?.vatLiableDate!)}
                </span>
              </p>

              <p className="text-xs text-gray-500 leading-4">
                Last Filed Return <br />
                <span className="text-sm text-gray-900 font-medium">
                  {pendingreturn?.lastfiling}
                </span>
              </p>
              <p className="text-xs text-gray-500 leading-4">
                Pending Returns
                <br />
                <span className="text-sm text-gray-900 font-medium">
                  {pendingreturn?.pending}
                </span>
              </p>
              <p className="text-xs text-gray-500 leading-4">
                Demand Pending <br />
                <span className="text-sm text-gray-900 font-medium">
                  {pendingchallan.count}
                </span>
              </p>
              <p className="text-xs text-gray-500 leading-4">
                Demand Amount <br />
                <span className="text-sm text-gray-900 font-medium">
                  ₹{pendingchallan.pending.toLocaleString("en-IN", {
                    maximumFractionDigits: 2,
                    minimumFractionDigits: 0,
                  })}
                </span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Return History Section */}
      {returndetails.map((item, index) => (
        <div
          key={index}
          className="bg-white rounded-lg border border-gray-200 shadow-sm mt-4 overflow-hidden"
        >
          <div className="bg-white">
            <p className="text-base px-4 py-3 font-semibold text-gray-900 border-b border-gray-200 bg-gray-50">
              Return History - {item.displayyear}
            </p>

            <div className="grow grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 p-3">
              {item.rentdetails.map((monthItem, monthIndex: number) => (
                <PropertiesDeatils
                  key={monthIndex}
                  name={monthItem.name}
                  status={monthItem.status}
                />
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default ShopView;

interface PropertiesDeatilsProps {
  name: string;
  status: Status;
}

const PropertiesDeatils = (props: PropertiesDeatilsProps) => {
  const textname = (): string => {
    switch (props.status) {
      case Status.PAID:
        return "Paid";
      case Status.DUE:
        return "Due";
      case Status.LATE:
        return "Late";
      case Status.INACTIVE:
        return "Inactive";
      case Status.PENDING:
        return "Pending";
      default:
        return "Due";
    }
  };

  const Component = (): React.ReactNode => {
    switch (props.status) {
      case Status.INACTIVE:
        return (
          <div className="bg-indigo-100 grid place-items-center border border-indigo-200 rounded-full w-8 h-8">
            <CarbonWarningSquare className="text-indigo-600 text-base" />
          </div>
        );
      case Status.PAID:
        return (
          <div className="bg-green-100 grid place-items-center border border-green-200 rounded-full w-8 h-8">
            <AntDesignCheckOutlined className="text-green-600 text-base" />
          </div>
        );
      case Status.LATE:
        return (
          <div className="bg-yellow-100 grid place-items-center border border-yellow-200 rounded-full w-8 h-8">
            <MaterialSymbolsCalendarClockRounded className="text-yellow-600 text-base" />
          </div>
        );
      case Status.DUE:
        return (
          <div className="bg-orange-100 grid place-items-center border border-orange-200 rounded-full w-8 h-8">
            <Fa6RegularHourglassHalf className="text-orange-600 text-base" />
          </div>
        );
      case Status.PENDING:
        return (
          <div className="bg-rose-100 grid place-items-center border border-rose-200 rounded-full w-8 h-8">
            <Fa6RegularCalendarXmark className="text-rose-600 text-base" />
          </div>
        );
      default:
        return (
          <div className="bg-rose-100 grid place-items-center border border-rose-200 rounded-full w-8 h-8">
            <MaterialSymbolsDoNotDisturbOnOutline className="text-rose-600 text-base" />
          </div>
        );
    }
  };

  return (
    <div className="p-2 flex items-center justify-start min-w-40 bg-gray-50 border border-gray-200 rounded-lg gap-2">
      <Component />
      <div>
        <p className="text-xs font-medium text-gray-900">{props.name}</p>
        <p className="text-xs text-gray-500">{textname()}</p>
      </div>
    </div>
  );
};
