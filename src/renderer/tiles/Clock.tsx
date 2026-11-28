import { useEffect, useState } from "react";
export function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="tile-clock">
      <span className="tile-label">LOCAL TIME</span>
      <time dateTime={now.toISOString()}>
        {now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        })}
      </time>
      <span className="tile-date">
        {now.toLocaleDateString([], {
          weekday: "long",
          month: "short",
          day: "numeric",
        })}
      </span>
    </div>
  );
}
