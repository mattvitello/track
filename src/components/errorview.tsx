export const ErrorView = ({ onRetry }: { onRetry?: () => void }) => {
  return (
    <div className="container:none py-12">
      <h4>{onRetry ? "Couldn’t load albums." : "Uh oh, something went wrong. Please refresh the page and try again."}</h4>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 text-sm underline hover:bg-highlight">
          Try again
        </button>
      )}
    </div>
  );
};
