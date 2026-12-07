export const demoRoster = [
  { id: "mateo", name: "Mateo Cárdenas", number: 7, status: "present" as const },
  { id: "thiago", name: "Thiago Ramos", number: 10, status: "present" as const },
  { id: "gael", name: "Gael Huamán", number: 4, status: "pending" as const },
  { id: "benjamin", name: "Benjamín Flores", number: 11, status: "present" as const },
  { id: "alessandro", name: "Alessandro Vega", number: 8, status: "late" as const },
  { id: "fabio", name: "Fabio Salazar", number: 2, status: "pending" as const },
  { id: "lucas", name: "Lucas Paredes", number: 9, status: "present" as const },
  { id: "dylan", name: "Dylan Torres", number: 5, status: "absent" as const },
];

export const demoDebts = [
  {
    id: "debt-1",
    athlete: "Gael Huamán",
    guardian: "Rosa Huamán",
    group: "Sub-12",
    months: "Marzo",
    amount: "S/ 180",
    days: 12,
    tone: "critical" as const,
  },
  {
    id: "debt-2",
    athlete: "Alessandro Vega",
    guardian: "Lucía Vega",
    group: "Sub-12",
    months: "Marzo",
    amount: "S/ 180",
    days: 8,
    tone: "warning" as const,
  },
  {
    id: "debt-3",
    athlete: "Dylan Torres",
    guardian: "Miguel Torres",
    group: "Sub-15",
    months: "Febrero + Marzo",
    amount: "S/ 360",
    days: 27,
    tone: "critical" as const,
  },
  {
    id: "debt-4",
    athlete: "Fabio Salazar",
    guardian: "Andrea Salazar",
    group: "Sub-12",
    months: "Marzo",
    amount: "S/ 180",
    days: 4,
    tone: "warning" as const,
  },
];

export const demoActivity = [
  {
    label: "Comprobante verificado",
    detail: "María Cárdenas · S/ 180.00",
    time: "Hace 8 min",
    tone: "lime" as const,
  },
  {
    label: "Asistencia actualizada",
    detail: "Sub-15 · 13 jugadores",
    time: "Hace 35 min",
    tone: "blue" as const,
  },
  {
    label: "Seguimiento pendiente",
    detail: "Dylan Torres · 2 periodos",
    time: "Hace 1 h",
    tone: "amber" as const,
  },
];

export const demoPayments = [
  {
    id: "PAY-1048",
    guardian: "María Cárdenas",
    athlete: "Mateo Cárdenas",
    method: "Yape",
    amount: "S/ 180.00",
    operation: "98543122",
    status: "verified" as const,
    received: "Hoy, 09:42",
  },
  {
    id: "PAY-1047",
    guardian: "Lucía Vega",
    athlete: "Alessandro Vega",
    method: "Plin",
    amount: "S/ 180.00",
    operation: "77190218",
    status: "pending" as const,
    received: "Hoy, 08:18",
  },
  {
    id: "PAY-1046",
    guardian: "Andrea Salazar",
    athlete: "Fabio Salazar",
    method: "Yape",
    amount: "S/ 180.00",
    operation: "66381004",
    status: "review" as const,
    received: "Ayer, 19:36",
  },
];
