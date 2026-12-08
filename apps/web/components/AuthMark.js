// The shopping-bag mark at the top of the login, sign-up and reset cards.
export default function AuthMark() {
  return (
    <div className="auth-card-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" fill="none">
        <defs>
          <linearGradient id="auth-bag-gradient" x1="7" y1="5" x2="33" y2="36" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8497FF" />
            <stop offset="1" stopColor="#2785FF" />
          </linearGradient>
        </defs>
        <path d="M12.5 14V11a7.5 7.5 0 0 1 15 0v3" stroke="#5578FF" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M8 14.5h24l2 19H6l2-19Z" fill="url(#auth-bag-gradient)" />
        <path d="M12 18v10" stroke="white" strokeOpacity=".38" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </div>
  );
}
