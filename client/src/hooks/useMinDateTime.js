import { useEffect, useState } from 'react';
import { toDateTimeLocal } from '../lib/events.js';

// The current local minute as a datetime-local value. Refreshes every 30
// seconds so a form left open never offers a time that has already passed.
export default function useMinDateTime() {
  const [min, setMin] = useState(() => toDateTimeLocal(new Date()));

  useEffect(() => {
    const timer = setInterval(() => setMin(toDateTimeLocal(new Date())), 30 * 1000);
    return () => clearInterval(timer);
  }, []);

  return min;
}
