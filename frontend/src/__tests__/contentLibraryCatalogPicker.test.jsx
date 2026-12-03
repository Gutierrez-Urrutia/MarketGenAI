// RF-VTA-02: el paso 2 de «Crear contenido → Propuesta» (Biblioteca) permite agregar servicios del
// catálogo. Antes el selector solo existía en el borrador de Oportunidades, que está oculto del menú.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { catalog, customersApi, proposals } = vi.hoisted(() => ({
  catalog: { getServices: vi.fn() },
  customersApi: { options: vi.fn(), list: vi.fn() },
  proposals: { createProposal: vi.fn(), generateProposalById: vi.fn(), updateProposal: vi.fn(), getProposals: vi.fn(), deleteProposal: vi.fn(), updateProposalStatus: vi.fn(), sendProposalToCrm: vi.fn() },
}));

vi.mock("html2pdf.js", () => ({ default: () => ({}) }));
vi.mock("@/context/LanguageContext", () => ({ useLanguage: () => ({ language: "es" }), LanguageProvider: ({ children }) => children }));
vi.mock("@/context/ThemeContext", () => ({ useTheme: () => ({ theme: "light" }), ThemeProvider: ({ children }) => children }));
vi.mock("@/api/catalogApi", () => catalog);
vi.mock("@/api/customersApi", () => ({ customersApi }));
vi.mock("@/api/proposalsApi", async (importOriginal) => ({ ...(await importOriginal()), ...proposals }));
vi.mock("@/api/axios", async (importOriginal) => {
  const actual = await importOriginal();
  const empty = () => Promise.resolve({ data: {} });
  return {
    ...actual,
    default: { ...actual.default, get: vi.fn(empty), post: vi.fn(empty), put: vi.fn(empty), delete: vi.fn(empty) },
    authTokenStore: { ...actual.authTokenStore, getUser: () => ({ name: "Ana", email: "ana@noondalton.com", roles: ["user"] }) },
  };
});

const BANCO = { id: "c1", name: "Marcela Rojas", email: "marcela@banco-demo.com", company: "Banco Horizonte", industry: "financial_services", size: "large" };
const MESA = { id: "s1", name: "Mesa de ayuda", description: "Atención 24/7", unit: "hora", price: 600, currency: "USD", conditions: "Pago a 30 días", active: true };
const SOPORTE = { id: "s2", name: "Soporte técnico nivel 1", description: "", unit: "hora", price: 18000, currency: "CLP", conditions: "", active: true };

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  customersApi.options.mockResolvedValue({ data: { industries: [], sizes: [] } });
  customersApi.list.mockResolvedValue({ data: { items: [], total: 0 } });
  proposals.getProposals.mockResolvedValue([]);
  catalog.getServices.mockResolvedValue([MESA, SOPORTE]);
});

const openStep2 = async () => {
  const { ContentLibraryPage } = await import("@/views/ContentLibraryPage");
  // Con un cliente ya elegido el paso 1 queda completo y se puede avanzar al paso 2.
  render(<ContentLibraryPage navigationState={{ openCreateContentModal: true, customer: BANCO }} />);
  await screen.findByTestId("selected-customer");
  fireEvent.click(await screen.findByRole("button", { name: /Continuar a Servicios y Precios|Continue to Services/i }));
};

const pick = async (name) => {
  fireEvent.focus(await screen.findByLabelText(/Agregar desde el catálogo|Add from catalog/i));
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
};

describe("Crear contenido → Propuesta: selector de servicios del catálogo", () => {
  it("el paso 2 ofrece el catálogo y al elegir un servicio agrega una fila con su nombre y precio", async () => {
    await openStep2();
    await pick("Mesa de ayuda");
    expect(screen.getByDisplayValue("Mesa de ayuda")).toBeTruthy();
    expect(screen.getByDisplayValue("600")).toBeTruthy();
    expect(catalog.getServices).toHaveBeenCalledWith(expect.objectContaining({ active: true }));
  });

  it("no consulta el catálogo hasta que se abre el selector", async () => {
    await openStep2();
    await screen.findByLabelText(/Agregar desde el catálogo|Add from catalog/i);
    expect(catalog.getServices).not.toHaveBeenCalled();
  });

  it("esta pantalla muestra USD: un servicio en otra moneda se rechaza con aviso y no agrega la fila", async () => {
    await openStep2();
    const before = screen.getAllByPlaceholderText(/./).length;
    await pick("Soporte técnico");
    expect((await screen.findByRole("alert")).textContent).toMatch(/USD/);
    expect(screen.queryByDisplayValue("Soporte técnico nivel 1")).toBeNull();
    expect(screen.getAllByPlaceholderText(/./).length).toBe(before);
  });

  it("al generar, la fila del catálogo viaja con su serviceId", async () => {
    proposals.createProposal.mockResolvedValue({ id: "p-new", title: "BPO Proposal for Finance" });
    proposals.generateProposalById.mockResolvedValue({ id: "p-new", title: "BPO Proposal for Finance" });
    await openStep2();
    await pick("Mesa de ayuda");
    fireEvent.click(await screen.findByRole("button", { name: /^Continuar$|^Continue$/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Generar borrador de propuesta|Generate Proposal Draft/i }));
    await waitFor(() => expect(proposals.generateProposalById).toHaveBeenCalled(), { timeout: 8000 });

    const options = proposals.generateProposalById.mock.calls[0][1];
    const items = options.lineItems || [];
    expect(items.some((item) => item.serviceId === "s1" && item.service === "Mesa de ayuda")).toBe(true);
    cleanup();
  }, 15000);
});
