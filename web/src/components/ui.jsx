export const Field = ({ label, hint, children }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);
export const ErrorNote = ({ children }) => (children ? <p className="error" role="alert">{children}</p> : null);
export const Status = ({ value, children }) => <span className={`status ${value}`}>{children}</span>;
export const Facts = ({ items }) => (
  <dl className="facts">{items.filter(([, v]) => v || v === 0).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
);
