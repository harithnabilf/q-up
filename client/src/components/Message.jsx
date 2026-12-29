// A page that only has something to say, for example "Queue not found."
export default function Message({ title, text, children }) {
  return (
    <div className="content-wrapper">
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}
