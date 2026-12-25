// src/components/LineIcon.jsx — IndiYatra's own thin line icons, to go with the Krishna and Arjuna drawings (Gopal, 25 Dec).
// Decorative: always beside words. The colour comes from the text around it (currentColor).
const PATHS = {
  // the flag on Arjuna's chariot: finishing
  flag: <><path d="M6 21.5V4.2" /><circle cx="6" cy="3" r="1.2" /><path d="M6 5.200c3.200-1.600 5.600 1.200 9 .4 1.800-.4 3.400-1.200 5.500-1-1.700 1-2.600 2-3 3.200 1.500.3 2.800.9 4 2-2.600-.2-4.200.7-6.200 1.300C12 12 9.500 9.800 6 12" /></>,
  // a book with a lotus on its cover: the prize
  book: <><path d="M5 19.200V5.300A2.300 2.300 0 0 1 7.300 3H19v14H7.200A2.200 2.200 0 0 0 5 19.200 2.200 2.200 0 0 0 7.200 21H19v-4" /><path d="M12.500 13.200c-1.500-1-2-2.700 0-5.700 2 3 1.500 4.700 0 5.700z" /><path d="M12.500 13.200c-2.200.3-3.800-.8-4.200-3.200 1.200 0 2.100.3 2.800.9M12.500 13.200c2.200.3 3.800-.8 4.200-3.200-1.200 0-2.100.3-2.800.9" /></>,
  // a lit lamp: the story behind an answer
  diya: <><path d="M3 13h18c-.6 4-3.800 6.500-9 6.500S3.600 17 3 13z" /><path d="M12 13c-2.600-1.800-2.600-4.600 0-9 2.600 4.400 2.600 7.200 0 9z" /></>,
};

export default function LineIcon({ name, size = 28, weight = 1.3 }) {
  return (
    <svg className="line-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
