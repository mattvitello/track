import { type AppType } from "next/app";
import { api } from "~/utils/api";
import Head from "next/head";
import { PageLayout } from "~/components/layout";
import "~/styles/globals.css";
import { useEffect, type ReactElement, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { restoreQueryClient } from "~/utils/query-cache";

const MyApp: AppType = ({ Component, pageProps }) => {
  const queryClient = useQueryClient();
  useEffect(() => restoreQueryClient(queryClient), [queryClient]);

  const getLayout = (Component as typeof Component & {
    getLayout?: (page: ReactElement) => ReactNode;
  }).getLayout ?? ((page: ReactElement) => <PageLayout>{page}</PageLayout>);

  return (
    <>
      <Head>
        <title>Track | Matt Vitello</title>
        <meta name="description" content="Tracking Matt Vitello and all that he does." />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      {getLayout(<Component {...pageProps} />)}
    </>
  );
};

export default api.withTRPC(MyApp);
