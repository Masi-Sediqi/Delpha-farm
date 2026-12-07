const decimalText = /^-?(?:\d+|\d*\.\d{1,2})$/;
const inputFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 2,
});

function displayValue(value) {
  if (value == null || value === "" || decimalText.test(value)) return value;
  const number = Number(value);
  return Number.isFinite(number) ? inputFormat.format(number) : value;
}

export default function DecimalInput({ value, defaultValue, step = "0.01", onChange, ...props }) {
  return (
    <input
      {...props}
      type="number"
      inputMode="decimal"
      step={step}
      value={displayValue(value)}
      defaultValue={displayValue(defaultValue)}
      onChange={onChange && ((event) => {
        const next = event.currentTarget.value;
        if (next === "" || decimalText.test(next)) onChange(event);
      })}
    />
  );
}
