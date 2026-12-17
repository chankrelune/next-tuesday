export function orderedZones() {
  const supportedZones = Intl.supportedValuesOf('timeZone');
  const requiredZones = [
    'America/New_York',
    'Australia/Lord_Howe',
    'Asia/Shanghai',
    'Pacific/Apia',
    'Africa/Casablanca',
    'Europe/London',
    'Asia/Kathmandu',
    'America/Santiago',
    'Pacific/Chatham',
  ];

  const filteredZones = requiredZones.filter((zone) => supportedZones.includes(zone));

  return [...new Set([...filteredZones, ...supportedZones])];
}
