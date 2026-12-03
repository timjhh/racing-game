export function Silk({ silk, trim }: { silk: string; trim: string }) {
  return <span className="silk" style={{ background: `linear-gradient(135deg, ${silk} 0 55%, ${trim} 55% 100%)` }} />;
}
