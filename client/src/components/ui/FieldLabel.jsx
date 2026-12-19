// One label treatment for every form control. A required field gets a small
// asterisk; optional fields stay plain so the form does not repeat "Optional."
// under every input. The asterisk is hidden from assistive tech because the
// control itself carries aria-required.
export default function FieldLabel({ htmlFor, required = false, children }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-2 block text-[0.8rem] font-medium tracking-[0.01em] text-ink-soft"
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="ml-1 text-danger">
          *
        </span>
      ) : null}
    </label>
  );
}
