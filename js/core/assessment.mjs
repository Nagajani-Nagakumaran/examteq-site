// Round up so a countdown never displays zero before its deadline.
export function remainingSeconds(deadline, now) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function elapsedSeconds(start, now) {
  return Math.max(0, Math.floor((now - start) / 1000));
}

export function scorePercentage(correct, total) {
  return total > 0 ? Math.round(correct / total * 100) : 0;
}

// A certificate is available only for a completed assessment.
export function certificateEligible(correct, attempted, total, threshold = 80) {
  return total > 0 && attempted === total && scorePercentage(correct, total) >= threshold;
}
