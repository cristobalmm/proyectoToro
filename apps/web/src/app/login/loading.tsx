import { LoadingScreen } from "@/components/nav/LoadingScreen";

/** Sin barra inferior: aún no hay sesión. El login va siempre en natación. */
export default function Loading() {
  return <LoadingScreen nav={false} theme="swimming" />;
}
