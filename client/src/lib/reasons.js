// Plain-English versions of the gap reasons the server records (see docs/api.md).
const CHECK_LABELS = {
  osv: 'Vulnerability database (OSV)',
  'npm-registry': 'npm registry',
  'npm-downloads': 'npm download counts',
};

export function checkLabel(check) {
  return CHECK_LABELS[check] ?? check;
}

export function reasonText(reason) {
  if (!reason) return 'Not checked';
  if (reason === 'lookup limit reached') return 'Too many packages to look up in one scan';
  if (reason === 'no public download data') return 'npm has no download data for this package';
  if (reason === 'registry:internal' || reason === 'downloads:internal') {
    return 'Internal error while checking';
  }
  if (reason.startsWith('osv-detail:')) return 'Advisory details did not load';
  if (reason.startsWith('osv:')) return 'The vulnerability database did not answer';
  if (reason.startsWith('registry:')) return 'The npm registry did not answer';
  if (reason.startsWith('downloads:')) return 'The npm download counts did not answer';
  return 'Not checked';
}
