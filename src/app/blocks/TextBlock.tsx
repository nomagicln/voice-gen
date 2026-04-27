export default function TextBlock({ lines }: { lines: string[] }) {
  return (
    <box flexDirection="column" paddingLeft={1} paddingRight={1}>
      {lines.map((l, i) => (
        <text key={i}>{l}</text>
      ))}
    </box>
  );
}
