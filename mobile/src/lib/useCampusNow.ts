import { useEffect, useState } from "react";

// Update campus-local labels without making any network requests.
export function useCampusNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
