type InfoButtonProps = {
  onClick: () => void;
};

export default function InfoButton({ onClick }: InfoButtonProps) {
  return (
    <button type="button" className="info-button" aria-label="Information" onClick={onClick}>
      i
    </button>
  );
}
