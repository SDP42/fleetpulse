// Page numbers are one-based PDF pages in Tata Motors catalogue 8854 445010 2.
const catalogue = 'https://brov1.adgstaging.in/frontend/images/tadte/TATA%20ACE%20CAT..pdf';
const modelId = '2118cccc5bfe4112a23f966121c084bf';
const modelPage = 'https://sketchfab.com/3d-models/tata-ace-model-' + modelId;
const assemblies = [
  ['Cooling', '50.1', 148, [
    [2,'278850100104','Radiator assembly','Transfers heat from the coolant to the air passing through the core.'],
    [6,'278850100108','Electric fan and shroud','Draws air through the radiator when road speed is low.'],
    [5,'279150100115','Fan thermoswitch','Switches the fan circuit in response to coolant temperature.'],
    [4,'278850100107','Radiator pressure cap','Seals the filler neck and regulates pressure in the cooling circuit.'],
    [8,'254750106307','Coolant expansion tank','Holds the coolant displaced as the engine warms.'],
    [3,'252750100327','Radiator drain cock','Provides a drain point at the radiator.'],
    [14,'278850105801','Lower radiator hose','Connects the radiator to the water inlet elbow.'],
    [17,'278850105803','Upper coolant hose','Connects the thermostat outlet to the upper coolant line.']
  ]],
  ['Engine', '01.5', 22, [
    [1,'278801150101','Cylinder head with valves','Houses the combustion chambers, valves and injector nozzles on the BS-II engine.'],
    [2,'278805107902','Camshaft','Times the opening and closing of the intake and exhaust valves.'],
    [4,'278801160101','Injector nozzle holder','Locates the diesel injector nozzle in the BS-II cylinder head.'],
    [11,'279005125111','Intake valve','Controls the air entering the cylinder during the intake stroke.'],
    [12,'279005125112','Exhaust valve','Opens the exhaust port to discharge combustion gases.']
  ]],
  ['Electrical', '15.1', 44, [
    [7,'282915409901','Alternator','The 12 V, 40 A alternator supplies the charging circuit.'],
    [6,'282915109903','SM82 starter motor','Cranks the engine during starting.'],
    [5,'279015146307','Alternator drive belt','Transmits crankshaft rotation to the alternator via a four-groove belt.'],
    [1,'278815143701','Alternator mounting bracket','Supports the alternator body on the engine.'],
    [4,'278815140102','Upper alternator bracket','Locates the upper alternator attachment.'],
    [10,'265454509913','Oil pressure switch','Signals the low oil pressure circuit.']
  ]],
  ['Intake & fuel', '09.1', 40, [
    [1,'279009130101','Air filter housing','Holds the filter element and channels air to the engine intake.'],
    [2,'279009130108','Air filter element','Traps airborne particles before they reach the engine.'],
    [8,'278809130105','Intake snorkel','Draws air through a screened inlet.'],
    [10,'278809135802','Snorkel intake hose','Carries air from the snorkel to the air filter.'],
    [13,'278809136302','Intake resonator','Dampens pressure pulses in the intake tract.'],
    [14,'279009110102','Fuel filter assembly','Houses the elements that filter the diesel supply.'],
    [15,'254709110119','Fuel filter element','Captures particles from the fuel stream.']
  ]],
  ['Clutch', '25.1', 52, [
    [1,'272425200113','Clutch disc','The 170 mm friction disc couples engine torque to the transmission.'],
    [2,'272425400113','Clutch cover assembly','Applies the clamping load to the clutch disc.'],
    [5,'272425600136','Clutch release yoke','Moves the release bearing when the clutch is operated.'],
    [6,'272425606001','Clutch release lever','Transfers cable movement to the release mechanism.'],
    [7,'272425600125','Clutch release bearing','Transmits axial force to disengage the clutch.']
  ]],
  ['Transmission', '26.1', 54, [
    [4,'285126010102','G65 four-speed gearbox','Transmits drive through four forward gear ratios.'],
    [1,'285126208203','Gearbox mounting bracket','Attaches the gearbox to its mount.'],
    [2,'285126103804','Rear gearbox housing','Encloses the rear section of the gear train.'],
    [3,'285126103801','Front gearbox housing','Forms the forward half of the gearbox casing.'],
    [5,'269026107202','Magnetic drain plug','Collects ferrous particles at the gearbox drain.'],
    [15,'285126209901','Speedometer adaptor','Connects the gearbox speed drive to the speedometer mechanism.']
  ]],
  ['Cab controls', '29.1', 72, [
    [3,'282929100108','Clutch pedal assembly','Moves the clutch cable through the pedal linkage.'],
    [4,'282929200116','Brake pedal assembly','Transfers driver input to the brake master cylinder.'],
    [9,'282929108701','Clutch assistance spring','Assists movement of the clutch pedal.'],
    [10,'282929208702','Brake return spring','Returns the brake pedal towards its resting position.'],
    [12,'282942100106','Tandem master cylinder','The 19.05 mm master cylinder converts pedal movement into hydraulic pressure.'],
    [24,'270254509930','Brake light switch','Operates the stop lamps when the brake pedal moves.'],
    [26,'282929100126','Clutch cable','Connects the pedal to the clutch release mechanism.']
  ]]
];
const parts = assemblies.flatMap(([group, table, page, rows]) =>
  rows.map(([figure, number, name, description]) => ({group, table, page, figure, number, name, description}))
);
// Only these demonstration channels have samples. Passive parts never acquire an invented sensor.
const signals = {
  '278850100104': {state:'Alert', label:'Coolant outlet temperature', unit:'°C', samples:[82,84,85,87,90,92,95,98,100,103], note:'Coolant temperature continues to rise in this replay. Compare it with the fan response before assigning a cause.'},
  '278850100108': {state:'Watch', label:'Fan speed · test fixture', unit:'rpm', samples:[1520,1510,1480,1430,1380,1300,1240,1190,1130,1080], note:'Fan speed falls while the fixture coolant temperature rises. This is a bench scenario.'},
  '282915409901': {state:'Nominal', label:'Charging voltage', unit:'V', samples:[13.8,14.0,14.1,14.0,13.9,14.0,14.1,14.0,14.0,14.1], note:'Charging voltage is steady across the recorded demo window.'},
  '279150100115': {state:'Nominal', label:'Switch contact', unit:'', value:'Closed', note:'The contact is closed in the final replay sample.'},
  '265454509913': {state:'Nominal', label:'Low-pressure warning', unit:'', value:'Inactive', note:'The warning circuit is inactive in the final replay sample.'},
  '270254509930': {state:'Nominal', label:'Stop-lamp circuit', unit:'', value:'Open', note:'The pedal is released in the final replay sample.'}
};
export {assemblies,parts,signals,catalogue,modelId,modelPage};
