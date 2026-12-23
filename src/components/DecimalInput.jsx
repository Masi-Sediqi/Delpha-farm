const decimalText = /^-?(?:\d+|\d*\.\d{1,2})$/;
const unrestrictedDecimalText = /^-?(?:\d+|\d*\.\d+)$/;
const inputFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 2,
});
const unrestrictedFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumSignificantDigits: 21,
});

function displayValue(value, pattern, format) {
  if (value == null || value === "" || pattern.test(value)) return value;
  const number = Number(value);
  return Number.isFinite(number) ? format.format(number) : value;
}

export default function DecimalInput({ value, defaultValue, step = "0.01", onChange, ...props }) {
  const pattern = step === "any" ? unrestrictedDecimalText : decimalText;
  const format = step === "any" ? unrestrictedFormat : inputFormat;
  return (
    <input
      {...props}
      type="number"
      inputMode="decimal"
      step={step}
      value={displayValue(value, pattern, format)}
      defaultValue={displayValue(defaultValue, pattern, format)}
      onChange={onChange && ((event) => {
        const next = event.currentTarget.value;
        if (next === "" || pattern.test(next)) onChange(event);
      })}
    />
  );
}
