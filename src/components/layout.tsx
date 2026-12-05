import type { PropsWithChildren, ReactNode } from "react";
import Image from "next/image";
import Sidebar from "~/components/sidebar";

export const PageLayout = (props: PropsWithChildren<{ mobileHeaderAction?: ReactNode }>) => {
  return (
    <main className="container:none min-h-screen px-8 pt-12 md:grid-cols-12 md:px-16">
      <div className={props.mobileHeaderAction ? "-mt-[30px] flex items-center justify-between gap-4 md:mt-0 md:inline" : "min-h-16 inline"}>
          <p className="text-center md:text-left">
              <Image
                src="/track-logo.png"
                alt="Logo"
                width={93}
                height={0}
                className={props.mobileHeaderAction ? "md:mt-[-30px]" : "-mt-30px"}
              />
          </p>
          {props.mobileHeaderAction && <div className="shrink-0 md:hidden">{props.mobileHeaderAction}</div>}
      </div>
      <div className="pt-8 md:float-right md:-mt-8 md:pt-0">
        {/* <ul>
          <li>
            <Link href="https://mattvitello.com/" className="hover:bg-highlight text-sm">
              <FaLink className="inline mr-1 text-xs"/>
              mattvitello.com
            </Link>
          </li>
        </ul> */}
      </div>
      <div className="grid grid-cols-12 gap-4 pt-8 md:pt-8">
        <div className="col-span-12 sm:col-span-12 md:col-span-2 md:pt-14">
          <Sidebar/>
        </div>
        <div className="col-span-12 sm:col-span-12 md:col-span-9">
          {props.children}
        </div>
      </div>
    </main>
  );
};
