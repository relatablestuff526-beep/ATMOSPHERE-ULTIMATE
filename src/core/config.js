/* ============================================================================
 * ATMOSPHERE ULTIMATE — Master Configuration, Station Catalogs & Registries
 * Scientific Integrity Policy: Zero fabricated live weather values.
 * ============================================================================ */

(function (global) {
  'use strict';

  const APP_META = {
    name: 'ATMOSPHERE ULTIMATE',
    bundleId: 'com.atmosphere.ultimate',
    version: '1.0.0',
    build: '2026.12.28',
    userAgent: 'AtmosphereUltimate/1.0 (iOS; meteorological-workstation; scientific-integrity)',
    safetyDisclaimer:
      'ATMOSPHERE ULTIMATE is a meteorological analysis and situational awareness workstation. Never rely on a single application during life-threatening weather. Always heed official National Weather Service warnings, Wireless Emergency Alerts (WEA), NOAA Weather Radio, and local emergency management instructions.'
  };

  // Dedicated Local Monitoring Profile: Flat Rock, Downriver Michigan & KDTX / WFO DTX
  const DEFAULT_LOCATIONS = [
    {
      id: 'flat-rock-mi',
      name: 'Flat Rock, MI',
      region: 'Downriver Michigan (Wayne / Monroe)',
      lat: 42.0964,
      lon: -83.2888,
      elevationM: 182,
      radar: 'KDTX',
      wfo: 'DTX',
      asos: 'KDTW',
      secondaryAsos: ['KONZ', 'KTTF', 'KYIP', 'KARB'],
      countyFips: '26163',
      sameCode: '026163',
      nwsZone: 'MIZ076',
      coopsStation: '9044020', // Gibraltar, MI
      nwpsGauges: ['ANNM4', 'DETM4', 'MONM4', 'FLTM4'],
      nwrStation: 'KEC63',
      raobStation: 'KDTX',
      isPrimaryDownriver: true
    },
    {
      id: 'wyandotte-mi',
      name: 'Wyandotte, MI',
      region: 'Downriver Michigan (Wayne County)',
      lat: 42.2142,
      lon: -83.1499,
      elevationM: 177,
      radar: 'KDTX',
      wfo: 'DTX',
      asos: 'KONZ',
      secondaryAsos: ['KDTW', 'KDET'],
      countyFips: '26163',
      sameCode: '026163',
      nwsZone: 'MIZ076',
      coopsStation: '9044030', // Wyandotte, MI
      nwpsGauges: ['DETM4', 'ANNM4'],
      nwrStation: 'KEC63',
      raobStation: 'KDTX',
      isPrimaryDownriver: true
    },
    {
      id: 'gibraltar-mi',
      name: 'Gibraltar / Grosse Ile, MI',
      region: 'Downriver / Lake Erie Mouth',
      lat: 42.0950,
      lon: -83.1896,
      elevationM: 176,
      radar: 'KDTX',
      wfo: 'DTX',
      asos: 'KONZ',
      secondaryAsos: ['KDTW', 'KTTF'],
      countyFips: '26163',
      sameCode: '026163',
      nwsZone: 'MIZ076',
      coopsStation: '9044020',
      nwpsGauges: ['ANNM4', 'MONM4'],
      nwrStation: 'KEC63',
      raobStation: 'KDTX',
      isPrimaryDownriver: true
    },
    {
      id: 'monroe-mi',
      name: 'Monroe, MI',
      region: 'SE Michigan / Western Lake Erie',
      lat: 41.9164,
      lon: -83.3977,
      elevationM: 181,
      radar: 'KDTX',
      wfo: 'DTX',
      asos: 'KTTF',
      secondaryAsos: ['KONZ', 'KDTW', 'KTOL'],
      countyFips: '26115',
      sameCode: '026115',
      nwsZone: 'MIZ083',
      coopsStation: '9044020',
      nwpsGauges: ['MONM4', 'ANNM4'],
      nwrStation: 'WNG647',
      raobStation: 'KDTX',
      isPrimaryDownriver: true
    },
    {
      id: 'detroit-metro-mi',
      name: 'Detroit Metro (KDTW)',
      region: 'Romulus / Wayne County, MI',
      lat: 42.2124,
      lon: -83.3534,
      elevationM: 197,
      radar: 'KDTX',
      wfo: 'DTX',
      asos: 'KDTW',
      secondaryAsos: ['KYIP', 'KDET', 'KONZ'],
      countyFips: '26163',
      sameCode: '026163',
      nwsZone: 'MIZ076',
      coopsStation: '9044030',
      nwpsGauges: ['DETM4', 'ANNM4'],
      nwrStation: 'KEC63',
      raobStation: 'KDTX',
      isPrimaryDownriver: false
    },
    {
      id: 'ann-arbor-mi',
      name: 'Ann Arbor, MI',
      region: 'Washtenaw County / Huron River',
      lat: 42.2808,
      lon: -83.7430,
      elevationM: 256,
      radar: 'KDTX',
      wfo: 'DTX',
      asos: 'KARB',
      secondaryAsos: ['KYIP', 'KDTW'],
      countyFips: '26161',
      sameCode: '026161',
      nwsZone: 'MIZ075',
      coopsStation: '9044020',
      nwpsGauges: ['ANNM4', 'DETM4'],
      nwrStation: 'KEC63',
      raobStation: 'KDTX',
      isPrimaryDownriver: false
    },
    {
      id: 'norman-ok',
      name: 'Norman, OK',
      region: 'National Weather Center / Southern Plains',
      lat: 35.2226,
      lon: -97.4395,
      elevationM: 357,
      radar: 'KTLX',
      wfo: 'OUN',
      asos: 'KOUN',
      secondaryAsos: ['KOKC'],
      countyFips: '40027',
      sameCode: '040027',
      nwsZone: 'OKZ029',
      coopsStation: '8771450',
      nwpsGauges: ['ANNM4'],
      nwrStation: 'WXK85',
      raobStation: 'KOUN',
      isPrimaryDownriver: false
    },
    {
      id: 'miami-fl',
      name: 'Miami, FL',
      region: 'South Florida / NHC Basin',
      lat: 25.7617,
      lon: -80.1918,
      elevationM: 4,
      radar: 'KAMX',
      wfo: 'MFL',
      asos: 'KMIA',
      secondaryAsos: ['KFLL'],
      countyFips: '12086',
      sameCode: '012086',
      nwsZone: 'FLZ173',
      coopsStation: '8723214',
      nwpsGauges: ['ANNM4'],
      nwrStation: 'KHB34',
      raobStation: 'KMFL',
      isPrimaryDownriver: false
    }
  ];

  // Built-in NEXRAD WSR-88D Directory (dynamically augmented by api.weather.gov/radar/stations)
  const NEXRAD_STATIONS = [
    { id: 'KDTX', s3: 'DTX', name: 'Detroit / Pontiac, MI', wfo: 'DTX', lat: 42.7000, lon: -83.4717, elevFt: 1216, state: 'MI' },
    { id: 'KGRR', s3: 'GRR', name: 'Grand Rapids, MI', wfo: 'GRR', lat: 42.8939, lon: -85.5447, elevFt: 856, state: 'MI' },
    { id: 'KAPX', s3: 'APX', name: 'Gaylord / N. Michigan, MI', wfo: 'APX', lat: 44.9072, lon: -84.7197, elevFt: 1561, state: 'MI' },
    { id: 'KMQT', s3: 'MQT', name: 'Marquette, MI', wfo: 'MQT', lat: 46.5311, lon: -87.5483, elevFt: 1518, state: 'MI' },
    { id: 'KIWX', s3: 'IWX', name: 'North Webster / N. Indiana', wfo: 'IWX', lat: 41.3586, lon: -85.7000, elevFt: 1057, state: 'IN' },
    { id: 'KCLE', s3: 'CLE', name: 'Cleveland, OH', wfo: 'CLE', lat: 41.4131, lon: -81.8597, elevFt: 863, state: 'OH' },
    { id: 'KILN', s3: 'ILN', name: 'Wilmington / Cincinnati, OH', wfo: 'ILN', lat: 39.4203, lon: -83.8217, elevFt: 1154, state: 'OH' },
    { id: 'KLOT', s3: 'LOT', name: 'Chicago / Romeoville, IL', wfo: 'LOT', lat: 41.6044, lon: -88.0847, elevFt: 761, state: 'IL' },
    { id: 'KMKX', s3: 'MKX', name: 'Milwaukee / Dousman, WI', wfo: 'MKX', lat: 42.9678, lon: -88.5506, elevFt: 1056, state: 'WI' },
    { id: 'KMPX', s3: 'MPX', name: 'Minneapolis / Chanhassen, MN', wfo: 'MPX', lat: 44.8489, lon: -93.5653, elevFt: 1044, state: 'MN' },
    { id: 'KDMX', s3: 'DMX', name: 'Des Moines / Johnston, IA', wfo: 'DMX', lat: 41.7311, lon: -93.7228, elevFt: 1079, state: 'IA' },
    { id: 'KEAX', s3: 'EAX', name: 'Kansas City / Pleasant Hill, MO', wfo: 'EAX', lat: 38.8103, lon: -94.2644, elevFt: 1093, state: 'MO' },
    { id: 'KLSX', s3: 'LSX', name: 'St. Louis, MO', wfo: 'LSX', lat: 38.6989, lon: -90.6828, elevFt: 706, state: 'MO' },
    { id: 'KTLX', s3: 'TLX', name: 'Oklahoma City / Twin Lakes, OK', wfo: 'OUN', lat: 35.3331, lon: -97.2778, elevFt: 1296, state: 'OK' },
    { id: 'KINX', s3: 'INX', name: 'Tulsa / Inola, OK', wfo: 'TSA', lat: 36.1750, lon: -95.5644, elevFt: 752, state: 'OK' },
    { id: 'KICT', s3: 'ICT', name: 'Wichita, KS', wfo: 'ICT', lat: 37.6544, lon: -97.4431, elevFt: 1384, state: 'KS' },
    { id: 'KOAX', s3: 'OAX', name: 'Omaha / Valley, NE', wfo: 'OAX', lat: 41.3203, lon: -96.3669, elevFt: 1260, state: 'NE' },
    { id: 'KFWS', s3: 'FWS', name: 'Dallas / Fort Worth, TX', wfo: 'FWD', lat: 32.5731, lon: -97.3031, elevFt: 751, state: 'TX' },
    { id: 'KHGX', s3: 'HGX', name: 'Houston / Galveston, TX', wfo: 'HGX', lat: 29.4719, lon: -95.0792, elevFt: 116, state: 'TX' },
    { id: 'KEWX', s3: 'EWX', name: 'Austin / San Antonio, TX', wfo: 'EWX', lat: 29.7039, lon: -98.0286, elevFt: 721, state: 'TX' },
    { id: 'KLZK', s3: 'LZK', name: 'Little Rock, AR', wfo: 'LZK', lat: 34.8364, lon: -92.2622, elevFt: 651, state: 'AR' },
    { id: 'KBMX', s3: 'BMX', name: 'Birmingham / Alabaster, AL', wfo: 'BMX', lat: 33.1722, lon: -86.7697, elevFt: 734, state: 'AL' },
    { id: 'KHTX', s3: 'HTX', name: 'Huntsville / Hytop, AL', wfo: 'HUN', lat: 34.9306, lon: -86.0833, elevFt: 1844, state: 'AL' },
    { id: 'KFFC', s3: 'FFC', name: 'Atlanta / Peachtree City, GA', wfo: 'FFC', lat: 33.3636, lon: -84.5658, elevFt: 972, state: 'GA' },
    { id: 'KAMX', s3: 'AMX', name: 'Miami, FL', wfo: 'MFL', lat: 25.6111, lon: -80.4128, elevFt: 115, state: 'FL' },
    { id: 'KTBW', s3: 'TBW', name: 'Tampa Bay / Ruskin, FL', wfo: 'TBW', lat: 27.7056, lon: -82.4017, elevFt: 139, state: 'FL' },
    { id: 'KMLB', s3: 'MLB', name: 'Melbourne, FL', wfo: 'MLB', lat: 28.1133, lon: -80.6542, elevFt: 117, state: 'FL' },
    { id: 'KRAX', s3: 'RAX', name: 'Raleigh / Durham, NC', wfo: 'RAH', lat: 35.6656, lon: -78.4897, elevFt: 446, state: 'NC' },
    { id: 'KLWX', s3: 'LWX', name: 'Sterling / Washington DC', wfo: 'LWX', lat: 38.9753, lon: -77.4778, elevFt: 374, state: 'VA' },
    { id: 'KDIX', s3: 'DIX', name: 'Philadelphia / Mt. Holly, NJ', wfo: 'PHI', lat: 39.9469, lon: -74.4108, elevFt: 247, state: 'NJ' },
    { id: 'KOKX', s3: 'OKX', name: 'New York City / Upton, NY', wfo: 'OKX', lat: 40.8656, lon: -72.8639, elevFt: 199, state: 'NY' },
    { id: 'KBUF', s3: 'BUF', name: 'Buffalo, NY', wfo: 'BUF', lat: 42.9489, lon: -78.7367, elevFt: 775, state: 'NY' },
    { id: 'KBOX', s3: 'BOX', name: 'Boston / Norton, MA', wfo: 'BOX', lat: 41.9558, lon: -71.1369, elevFt: 232, state: 'MA' },
    { id: 'KPBZ', s3: 'PBZ', name: 'Pittsburgh, PA', wfo: 'PBZ', lat: 40.5317, lon: -80.2181, elevFt: 1283, state: 'PA' },
    { id: 'KFTG', s3: 'FTG', name: 'Denver / Front Range, CO', wfo: 'BOU', lat: 39.7867, lon: -104.5458, elevFt: 5560, state: 'CO' },
    { id: 'KSLC', s3: 'MTX', name: 'Salt Lake City / Promontory, UT', wfo: 'SLC', lat: 41.2628, lon: -112.4478, elevFt: 6591, state: 'UT' },
    { id: 'KIWA', s3: 'IWA', name: 'Phoenix, AZ', wfo: 'PSR', lat: 33.2892, lon: -111.6700, elevFt: 1419, state: 'AZ' },
    { id: 'KMUX', s3: 'MUX', name: 'San Francisco Bay Area, CA', wfo: 'MTR', lat: 37.1553, lon: -121.8983, elevFt: 3550, state: 'CA' },
    { id: 'KVTX', s3: 'VTX', name: 'Los Angeles / Ventura, CA', wfo: 'LOX', lat: 34.4117, lon: -119.1794, elevFt: 2792, state: 'CA' },
    { id: 'KATX', s3: 'ATX', name: 'Seattle / Tacoma, WA', wfo: 'SEW', lat: 48.1944, lon: -122.4958, elevFt: 641, state: 'WA' }
  ];

  // All 11 Required NEXRAD Level-3 Radial Products (+ fallback codes & official scientific color palettes)
  const NEXRAD_PRODUCTS = [
    {
      code: 'N0B',
      fallbacks: ['N0Q', 'N0R'],
      name: 'Base Reflectivity (0.5°)',
      shortName: 'REF',
      unit: 'dBZ',
      gateResKm: 0.25,
      maxRangeKm: 460,
      description: 'Super-resolution 0.5° radar reflectivity factor measuring hydrometeor backscatter power.',
      palette: [
        [-30, '#101826'], [-15, '#1d2d44'], [-5, '#2c4969'], [5, '#04e9e7'],
        [10, '#019ff4'], [15, '#0300f4'], [20, '#02fd02'], [25, '#01c501'],
        [30, '#008e00'], [35, '#fdf802'], [40, '#e5bc00'], [45, '#fd9500'],
        [50, '#fd0000'], [55, '#d40000'], [60, '#bc0000'], [65, '#f800fd'],
        [70, '#9854c6'], [75, '#fdfdfd']
      ]
    },
    {
      code: 'N0G',
      fallbacks: ['N0U', 'N0V'],
      name: 'Base Radial Velocity (0.5°)',
      shortName: 'VEL',
      unit: 'kt',
      valueMultiplier: 1.94384, // m/s -> knots when Level-3 scale is 0.5 m/s
      gateResKm: 0.25,
      maxRangeKm: 300,
      description: 'Doppler radial velocity toward (green/cyan) and away from (red/yellow) the radar feedhorn.',
      palette: [
        [-100, '#00e5ff'], [-70, '#00b4d8'], [-50, '#00ff66'], [-35, '#00cc44'],
        [-20, '#008f30'], [-10, '#1e5e32'], [-2, '#3a4742'], [2, '#4d3b3b'],
        [10, '#7a1f1f'], [20, '#b81414'], [35, '#f01e1e'], [50, '#ff6b1a'],
        [70, '#ffd166'], [100, '#fff3b0']
      ]
    },
    {
      code: 'N0S',
      fallbacks: ['N1S'],
      name: 'Storm-Relative Velocity (SRV)',
      shortName: 'SRV',
      unit: 'kt',
      gateResKm: 1.0,
      maxRangeKm: 230,
      description: 'Radial velocity with mean storm motion vector subtracted to isolate mesocyclone rotation.',
      palette: [
        [-70, '#00f5d4'], [-50, '#00ef6d'], [-30, '#05a84b'], [-15, '#1b5e37'],
        [-5, '#3b4a42'], [5, '#4f3b3b'], [15, '#8c1c1c'], [30, '#e01e1e'],
        [50, '#ff7b00'], [70, '#ffee65']
      ]
    },
    {
      code: 'NSW',
      fallbacks: [],
      name: 'Base Spectrum Width',
      shortName: 'SW',
      unit: 'kt',
      gateResKm: 0.25,
      maxRangeKm: 230,
      description: 'Velocity dispersion within each radar pulse volume; highlights shear zones and severe turbulence.',
      palette: [
        [0, '#182232'], [4, '#2d4a6e'], [8, '#3b82f6'], [12, '#22c55e'],
        [16, '#eab308'], [20, '#f97316'], [26, '#ef4444'], [32, '#f8fafc']
      ]
    },
    {
      code: 'N0X',
      fallbacks: ['NAX'],
      name: 'Differential Reflectivity (ZDR)',
      shortName: 'ZDR',
      unit: 'dB',
      gateResKm: 0.25,
      maxRangeKm: 300,
      description: 'Horizontal-to-vertical reflectivity ratio; positive in oblate raindrops, ~0 dB in tumbling hail/snow.',
      palette: [
        [-4, '#1e293b'], [-2, '#64748b'], [-0.5, '#94a3b8'], [0.2, '#38bdf8'],
        [1.0, '#22c55e'], [2.0, '#eab308'], [3.0, '#f97316'], [4.0, '#ef4444'],
        [5.5, '#ec4899'], [7.5, '#fdf4ff']
      ]
    },
    {
      code: 'N0C',
      fallbacks: ['NAC'],
      name: 'Correlation Coefficient (CC / ρHV)',
      shortName: 'CC',
      unit: 'ρHV',
      gateResKm: 0.25,
      maxRangeKm: 300,
      description: 'Dual-pol H/V pulse correlation; values < 0.85 co-located with rotation indicate Tornado Debris Signatures (TDS).',
      palette: [
        [0.20, '#1e1b4b'], [0.45, '#1d4ed8'], [0.70, '#06b6d4'], [0.82, '#22c55e'],
        [0.90, '#eab308'], [0.95, '#f97316'], [0.97, '#dc2626'], [0.99, '#991b1b'],
        [1.02, '#fca5a5']
      ]
    },
    {
      code: 'N0K',
      fallbacks: ['NAK'],
      name: 'Specific Differential Phase (KDP)',
      shortName: 'KDP',
      unit: '°/km',
      gateResKm: 0.25,
      maxRangeKm: 300,
      description: 'Phase shift per km between H and V pulses; immune to hail contamination for extreme rainfall rate detection.',
      palette: [
        [-1.0, '#1e293b'], [0.0, '#334155'], [0.5, '#0ea5e9'], [1.0, '#22c55e'],
        [2.0, '#eab308'], [3.5, '#f97316'], [5.0, '#ef4444'], [7.5, '#f43f5e'],
        [10.0, '#ffffff']
      ]
    },
    {
      code: 'N0H',
      fallbacks: ['HHC'],
      name: 'Hydrometeor Classification (HCA)',
      shortName: 'HCA',
      unit: 'Class',
      isCategorical: true,
      gateResKm: 0.25,
      maxRangeKm: 300,
      description: 'Fuzzy-logic dual-pol classification of radar echoes into rain, snow, graupel, hail, clutter, or biological targets.',
      categories: {
        10: { label: 'Biological (BI)', color: '#94a3b8' },
        20: { label: 'Ground Clutter / AP', color: '#475569' },
        30: { label: 'Ice Crystals (IC)', color: '#bae6fd' },
        40: { label: 'Dry Snow (DS)', color: '#38bdf8' },
        50: { label: 'Wet Snow (WS)', color: '#0284c7' },
        60: { label: 'Light/Mod Rain (RA)', color: '#22c55e' },
        70: { label: 'Heavy Rain (HR)', color: '#15803d' },
        80: { label: 'Big Drops (BD)', color: '#eab308' },
        90: { label: 'Graupel (GR)', color: '#f97316' },
        100: { label: 'Hail / Rain Mix (HA)', color: '#ef4444' },
        110: { label: 'Large Hail (LH)', color: '#be123c' },
        120: { label: 'Giant Hail (GH)', color: '#f8fafc' },
        140: { label: 'Unknown (UK)', color: '#64748b' },
        150: { label: 'Range Folded (RF)', color: '#9333ea' }
      },
      palette: [
        [10, '#94a3b8'], [30, '#bae6fd'], [40, '#38bdf8'], [50, '#0284c7'],
        [60, '#22c55e'], [70, '#15803d'], [80, '#eab308'], [90, '#f97316'],
        [100, '#ef4444'], [110, '#be123c'], [120, '#f8fafc']
      ]
    },
    {
      code: 'EET',
      fallbacks: ['NET'],
      name: 'Enhanced Echo Tops',
      shortName: 'EET',
      unit: 'kft',
      gateResKm: 1.0,
      maxRangeKm: 345,
      description: 'Maximum 18.5 dBZ storm summit altitude in thousands of feet MSL; overshooting tops indicate intense updrafts.',
      palette: [
        [5, '#1e3a5f'], [15, '#0284c7'], [25, '#22c55e'], [35, '#eab308'],
        [45, '#f97316'], [50, '#ef4444'], [60, '#e11d48'], [70, '#ffffff']
      ]
    },
    {
      code: 'DVL',
      fallbacks: ['NVL'],
      name: 'Vertically Integrated Liquid (VIL)',
      shortName: 'VIL',
      unit: 'kg/m²',
      gateResKm: 1.0,
      maxRangeKm: 460,
      description: 'Column-integrated liquid water equivalent; values > 50 kg/m² strongly correlate with severe hail cores.',
      palette: [
        [1, '#1e3a5f'], [5, '#0284c7'], [15, '#22c55e'], [25, '#eab308'],
        [35, '#f97316'], [50, '#ef4444'], [65, '#f43f5e'], [80, '#ffffff']
      ]
    },
    {
      code: 'DAA',
      fallbacks: ['DTA', 'OHA'],
      name: 'One-Hour Precip Accumulation',
      shortName: '1HP',
      unit: 'in',
      gateResKm: 0.25,
      maxRangeKm: 230,
      description: 'Dual-pol quantitative precipitation estimate (QPE) accumulated over the trailing 60 minutes.',
      palette: [
        [0.01, '#1e3a5f'], [0.10, '#38bdf8'], [0.25, '#22c55e'], [0.50, '#16a34a'],
        [1.00, '#eab308'], [1.50, '#f97316'], [2.50, '#ef4444'], [4.00, '#ffffff']
      ]
    }
  ];

  // NOAA Weather Radio Reference Catalog (Focus on Michigan/Downriver + Major Regional Transmitters)
  const NOAA_WEATHER_RADIO_STATIONS = [
    { call: 'KEC63', city: 'Detroit / Southfield, MI', freq: '162.550 MHz', ch: 'WX1', wfo: 'DTX', powerW: 1000, counties: ['Wayne (026163)', 'Oakland (026125)', 'Macomb (026099)', 'Washtenaw (026161)', 'Monroe (026115)', 'St. Clair (026147)', 'Livingston (026093)'] },
    { call: 'WNG647', city: 'Adrian / Lenawee, MI', freq: '162.450 MHz', ch: 'WX5', wfo: 'DTX', powerW: 300, counties: ['Lenawee (026091)', 'Monroe (026115)', 'Washtenaw (026161)', 'Hillsdale (026059)'] },
    { call: 'WXM33', city: 'Clio / Flint, MI', freq: '162.425 MHz', ch: 'WX4', wfo: 'DTX', powerW: 1000, counties: ['Genesee (026049)', 'Saginaw (026145)', 'Lapeer (026087)', 'Shiawassee (026155)', 'Tuscola (026157)'] },
    { call: 'WNG574', city: 'Sandusky / Thumb, MI', freq: '162.525 MHz', ch: 'WX7', wfo: 'DTX', powerW: 300, counties: ['Sanilac (026151)', 'Huron (026063)', 'St. Clair (026147)'] },
    { call: 'WXM40', city: 'Onondaga / Lansing, MI', freq: '162.400 MHz', ch: 'WX2', wfo: 'GRR', powerW: 1000, counties: ['Ingham (026065)', 'Eaton (026045)', 'Jackson (026075)', 'Calhoun (026025)'] },
    { call: 'KIG63', city: 'Grand Rapids, MI', freq: '162.550 MHz', ch: 'WX1', wfo: 'GRR', powerW: 1000, counties: ['Kent (026081)', 'Ottawa (026139)', 'Allegan (026005)', 'Muskegon (026121)'] },
    { call: 'WXL51', city: 'Toledo / Sandusky, OH', freq: '162.500 MHz', ch: 'WX6', wfo: 'CLE', powerW: 1000, counties: ['Lucas (039095)', 'Wood (039173)', 'Ottawa (039123)', 'Monroe MI (026115)'] },
    { call: 'KHB32', city: 'Cleveland, OH', freq: '162.550 MHz', ch: 'WX1', wfo: 'CLE', powerW: 1000, counties: ['Cuyahoga (039035)', 'Lorain (039093)', 'Lake (039085)'] },
    { call: 'KWO39', city: 'Chicago, IL', freq: '162.550 MHz', ch: 'WX1', wfo: 'LOT', powerW: 1000, counties: ['Cook (017031)', 'DuPage (017043)', 'Will (017197)', 'Lake (017097)'] },
    { call: 'WXK85', city: 'Oklahoma City, OK', freq: '162.400 MHz', ch: 'WX2', wfo: 'OUN', powerW: 1000, counties: ['Oklahoma (040109)', 'Cleveland (040027)', 'Canadian (040017)'] },
    { call: 'KWO35', city: 'New York City, NY', freq: '162.550 MHz', ch: 'WX1', wfo: 'OKX', powerW: 1000, counties: ['New York (036061)', 'Kings (036047)', 'Queens (036081)'] },
    { call: 'KHB34', city: 'Miami, FL', freq: '162.550 MHz', ch: 'WX1', wfo: 'MFL', powerW: 1000, counties: ['Miami-Dade (012086)', 'Broward (012011)'] }
  ];

  // 6 Modular Workspaces organizing all 34 Modules (A through AH) cleanly
  const WORKSPACES = [
    { id: 'observe', label: 'Observe', icon: 'sun', subtitle: 'Now, Forecast, Multi-Site & Widgets' },
    { id: 'radar', label: 'Radar & GIS', icon: 'radar', subtitle: 'NEXRAD L3, Storm Track, GOES, GLM & GIS' },
    { id: 'severe', label: 'Severe', icon: 'alert', subtitle: 'Alerts, Spotter, NWR, Rules & Safety' },
    { id: 'science', label: 'Science', icon: 'skewt', subtitle: 'Skew-T, NWP Models, Winter, Intel & Verify' },
    { id: 'domain', label: 'Domain', icon: 'globe', subtitle: 'Hydro, Aviation, Marine, AQ, Space & Earth' },
    { id: 'research', label: 'Research', icon: 'archive', subtitle: 'Climate, Archive, Education, Offline & Export' }
  ];

  // Complete 34-Module Registry (A through AH)
  const MODULES_REGISTRY = [
    { code: 'A', id: 'forecast', workspace: 'observe', title: 'Observation & Forecast', shortTitle: 'Now & Forecast', sourceIds: ['NWS_API', 'OPEN_METEO_NWP'], status: 'ACTIVE' },
    { code: 'AC', id: 'multiloc', workspace: 'observe', title: 'Multi-Location Monitor', shortTitle: 'Locations', sourceIds: ['NWS_API', 'OPEN_METEO_NWP'], status: 'ACTIVE' },
    { code: 'AE', id: 'dashboard', workspace: 'observe', title: 'Custom Dashboard Builder', shortTitle: 'Dashboard', sourceIds: ['NWS_API', 'OPEN_METEO_NWP', 'NOAA_COOPS'], status: 'ACTIVE' },
    { code: 'AF', id: 'widgets', workspace: 'observe', title: 'iOS Widgets Studio', shortTitle: 'iOS Widgets', sourceIds: ['NWS_API', 'NEXRAD_L3', 'OPEN_METEO_AQ'], status: 'ACTIVE' },
    { code: 'Y', id: 'pws', workspace: 'observe', title: 'Personal Weather Stations', shortTitle: 'PWS & Mesonet', sourceIds: ['NWS_API', 'PWS_CONNECTOR'], status: 'ACTIVE' },

    { code: 'B', id: 'nexrad', workspace: 'radar', title: 'NEXRAD Level-3 Radar Lab', shortTitle: 'NEXRAD Lab', sourceIds: ['NEXRAD_L3', 'NWS_API'], status: 'ACTIVE' },
    { code: 'D', id: 'stormtrack', workspace: 'radar', title: 'Storm Analysis & Tracking', shortTitle: 'Storm Track', sourceIds: ['NEXRAD_L3', 'NWS_API'], status: 'ACTIVE' },
    { code: 'G', id: 'goes', workspace: 'radar', title: 'GOES-19 / GOES-18 Satellite', shortTitle: 'GOES Satellite', sourceIds: ['NOAA_GOES'], status: 'ACTIVE' },
    { code: 'H', id: 'lightning', workspace: 'radar', title: 'Lightning Monitoring', shortTitle: 'Lightning', sourceIds: ['GOES_GLM', 'NWS_API'], status: 'ACTIVE' },
    { code: 'R', id: 'gis', workspace: 'radar', title: 'Interactive GIS Weather Map', shortTitle: 'GIS Layers', sourceIds: ['NOAA_OPENGEO', 'RAINVIEWER', 'NWS_API', 'NOAA_SPC'], status: 'ACTIVE' },

    { code: 'C', id: 'alerts', workspace: 'severe', title: 'Severe Weather Monitor', shortTitle: 'Severe Alerts', sourceIds: ['NWS_API', 'NOAA_SPC'], status: 'ACTIVE' },
    { code: 'I', id: 'spotter', workspace: 'severe', title: 'Storm Spotter Workstation', shortTitle: 'Spotter Desk', sourceIds: ['NWS_API', 'NEXRAD_L3'], status: 'ACTIVE' },
    { code: 'Q', id: 'nwr', workspace: 'severe', title: 'NOAA Weather Radio Center', shortTitle: 'NOAA Radio', sourceIds: ['NWS_API'], status: 'ACTIVE' },
    { code: 'S', id: 'notifications', workspace: 'severe', title: 'Notifications & Automation', shortTitle: 'Alert Rules', sourceIds: ['NWS_API', 'OPEN_METEO_NWP'], status: 'ACTIVE' },
    { code: 'AB', id: 'preparedness', workspace: 'severe', title: 'Emergency Preparedness', shortTitle: 'Preparedness', sourceIds: ['NWS_API'], status: 'ACTIVE' },

    { code: 'E', id: 'sounding', workspace: 'science', title: 'Instability & Sounding Lab', shortTitle: 'Skew-T Lab', sourceIds: ['IEM_MESONET', 'OPEN_METEO_NWP'], status: 'ACTIVE' },
    { code: 'F', id: 'models', workspace: 'science', title: 'NWP Model Laboratory', shortTitle: 'NWP Models', sourceIds: ['OPEN_METEO_NWP', 'NWS_API'], status: 'ACTIVE' },
    { code: 'K', id: 'winter', workspace: 'science', title: 'Winter Weather Laboratory', shortTitle: 'Winter Lab', sourceIds: ['NWS_API', 'OPEN_METEO_NWP', 'NOAA_OPENGEO'], status: 'ACTIVE' },
    { code: 'T', id: 'intelligence', workspace: 'science', title: 'Weather Intelligence & AFD', shortTitle: 'Intel & AFD', sourceIds: ['NWS_API'], status: 'ACTIVE' },
    { code: 'AA', id: 'verification', workspace: 'science', title: 'Forecast Verification Lab', shortTitle: 'Verification', sourceIds: ['OPEN_METEO_NWP', 'NWS_API'], status: 'ACTIVE' },

    { code: 'J', id: 'hydrology', workspace: 'domain', title: 'Hydrology & Flood Monitor', shortTitle: 'Hydrology', sourceIds: ['NOAA_NWPS', 'USGS_WATER'], status: 'ACTIVE' },
    { code: 'L', id: 'tropical', workspace: 'domain', title: 'Tropical Weather Center', shortTitle: 'Tropical', sourceIds: ['NOAA_NHC', 'NOAA_GOES'], status: 'ACTIVE' },
    { code: 'M', id: 'aviation', workspace: 'domain', title: 'Aviation Weather Center', shortTitle: 'Aviation', sourceIds: ['NOAA_AWC', 'NWS_API'], status: 'ACTIVE' },
    { code: 'N', id: 'marine', workspace: 'domain', title: 'Marine & Great Lakes', shortTitle: 'Marine', sourceIds: ['NOAA_COOPS', 'OPEN_METEO_AQ', 'NOAA_NDBC'], status: 'ACTIVE' },
    { code: 'O', id: 'airquality', workspace: 'domain', title: 'Air Quality Monitoring', shortTitle: 'Air Quality', sourceIds: ['OPEN_METEO_AQ'], status: 'ACTIVE' },
    { code: 'U', id: 'astronomy', workspace: 'domain', title: 'Astronomy & Ephemeris', shortTitle: 'Astronomy', sourceIds: ['MEEUS_EPHEMERIS', 'OPEN_METEO_NWP'], status: 'ACTIVE' },
    { code: 'V', id: 'space', workspace: 'domain', title: 'Solar & Space Weather', shortTitle: 'Space Wx', sourceIds: ['NOAA_SWPC'], status: 'ACTIVE' },
    { code: 'W', id: 'earthquakes', workspace: 'domain', title: 'Earthquake Monitoring', shortTitle: 'Earthquakes', sourceIds: ['USGS_QUAKE'], status: 'ACTIVE' },
    { code: 'X', id: 'wildfire', workspace: 'domain', title: 'Wildfire & Fire Weather', shortTitle: 'Wildfires', sourceIds: ['NIFC_NASA_FIRE', 'NWS_API', 'NOAA_SPC'], status: 'ACTIVE' },

    { code: 'P', id: 'climate', workspace: 'research', title: 'Climate & Historical Data', shortTitle: 'Climate', sourceIds: ['OPEN_METEO_AQ', 'NWS_API'], status: 'ACTIVE' },
    { code: 'AD', id: 'events', workspace: 'research', title: 'Historical Event Archive', shortTitle: 'Event Archive', sourceIds: ['OPEN_METEO_AQ'], status: 'ACTIVE' },
    { code: 'Z', id: 'education', workspace: 'research', title: 'Meteorological Education', shortTitle: 'Education', sourceIds: ['NWS_API'], status: 'ACTIVE' },
    { code: 'AG', id: 'offline', workspace: 'research', title: 'Offline Data Center', shortTitle: 'Offline Vault', sourceIds: ['LOCAL_VAULT'], status: 'ACTIVE' },
    { code: 'AH', id: 'export', workspace: 'research', title: 'Research & Data Export', shortTitle: 'Export & Registry', sourceIds: ['ALL_SOURCES'], status: 'ACTIVE' }
  ];

  const SOURCES_REGISTRY = {
    NWS_API: { name: 'NOAA National Weather Service API', host: 'api.weather.gov', official: true, license: 'US Public Domain (NOAA/NWS)', ttlSec: 300 },
    NEXRAD_L3: { name: 'NOAA WSR-88D Level-3 Binary (Unidata AWS)', host: 'unidata-nexrad-level3.s3.amazonaws.com', official: true, license: 'NOAA Open Data', ttlSec: 120 },
    NOAA_OPENGEO: { name: 'NOAA NCEP GeoServer (MRMS & Radar WMS)', host: 'opengeo.ncep.noaa.gov', official: true, license: 'US Public Domain (NOAA/NCEP)', ttlSec: 180 },
    IEM_MESONET: { name: 'Iowa Environmental Mesonet (RAOB & NEXRAD)', host: 'mesonet.agron.iastate.edu', official: false, license: 'Iowa State University IEM Open Data', ttlSec: 900 },
    RAINVIEWER: { name: 'RainViewer Global Weather Radar API', host: 'api.rainviewer.com', official: false, license: 'RainViewer Public API', ttlSec: 300 },
    NOAA_GOES: { name: 'NOAA NESDIS STAR GOES-19 / GOES-18 ABI', host: 'cdn.star.nesdis.noaa.gov', official: true, license: 'US Public Domain (NOAA/NESDIS)', ttlSec: 300 },
    GOES_GLM: { name: 'NOAA GOES-19 Geostationary Lightning Mapper', host: 'cdn.star.nesdis.noaa.gov', official: true, license: 'US Public Domain (NOAA/NESDIS)', ttlSec: 180 },
    NOAA_SPC: { name: 'NWS Storm Prediction Center', host: 'www.spc.noaa.gov', official: true, license: 'US Public Domain (NOAA/SPC)', ttlSec: 600 },
    NOAA_NHC: { name: 'NWS National Hurricane Center', host: 'www.nhc.noaa.gov', official: true, license: 'US Public Domain (NOAA/NHC)', ttlSec: 900 },
    NOAA_AWC: { name: 'NWS Aviation Weather Center', host: 'aviationweather.gov', official: true, license: 'US Public Domain (NOAA/AWC)', ttlSec: 300 },
    NOAA_NWPS: { name: 'NOAA National Water Prediction Service', host: 'api.water.noaa.gov', official: true, license: 'US Public Domain (NOAA/OWP)', ttlSec: 600 },
    USGS_WATER: { name: 'USGS Water Data OGC API', host: 'api.waterdata.usgs.gov', official: true, license: 'US Public Domain (USGS)', ttlSec: 1800 },
    NOAA_COOPS: { name: 'NOAA CO-OPS Tides & Water Levels', host: 'api.tidesandcurrents.noaa.gov', official: true, license: 'US Public Domain (NOAA/NOS)', ttlSec: 360 },
    NOAA_NDBC: { name: 'NOAA National Data Buoy Center', host: 'www.ndbc.noaa.gov', official: true, license: 'US Public Domain (NOAA/NDBC)', ttlSec: 900 },
    OPEN_METEO_NWP: { name: 'Open-Meteo Multi-Model NWP (HRRR/GFS/ECMWF/GEM/ICON)', host: 'api.open-meteo.com', official: false, license: 'CC BY 4.0 (Open-Meteo / NOAA / ECMWF / DWD / ECCC)', ttlSec: 900 },
    OPEN_METEO_AQ: { name: 'Open-Meteo Air Quality, Marine & ERA5 Climate', host: 'air-quality-api.open-meteo.com', official: false, license: 'CC BY 4.0 (Open-Meteo / Copernicus ERA5 & CAMS)', ttlSec: 1200 },
    NOAA_SWPC: { name: 'NOAA Space Weather Prediction Center', host: 'services.swpc.noaa.gov', official: true, license: 'US Public Domain (NOAA/SWPC)', ttlSec: 180 },
    USGS_QUAKE: { name: 'USGS Earthquake Hazards Program', host: 'earthquake.usgs.gov', official: true, license: 'US Public Domain (USGS)', ttlSec: 300 },
    NIFC_NASA_FIRE: { name: 'NIFC WFIGS & NASA Earthdata EONET', host: 'services3.arcgis.com / eonet.gsfc.nasa.gov', official: true, license: 'US Public Domain (NIFC / NASA)', ttlSec: 900 },
    ECCC_CANADA: { name: 'Environment and Climate Change Canada', host: 'api.weather.gc.ca', official: true, license: 'ECCC Open Government Licence', ttlSec: 900 },
    MEEUS_EPHEMERIS: { name: 'Astronomical Algorithms (Meeus Solar/Lunar Ephemeris)', host: 'local-ephemeris-engine', official: false, license: 'Deterministic Geophysical Calculation', ttlSec: 60 },
    PWS_CONNECTOR: { name: 'CWOP / MADIS & Personal Weather Station Connector', host: 'api.weather.gov / user-pws', official: false, license: 'Citizen / Owner Observation', ttlSec: 300 },
    LOCAL_VAULT: { name: 'Atmosphere Persistent Local Vault (IndexedDB + iOS Document Dir)', host: 'device-local', official: false, license: 'User Local Data', ttlSec: 0 }
  };

  global.AtmosphereConfig = {
    APP_META,
    DEFAULT_LOCATIONS,
    NEXRAD_STATIONS,
    NEXRAD_PRODUCTS,
    NOAA_WEATHER_RADIO_STATIONS,
    WORKSPACES,
    MODULES_REGISTRY,
    SOURCES_REGISTRY
  };
})(typeof window !== 'undefined' ? window : globalThis);
