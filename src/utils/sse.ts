import { Response } from "express";

interface SSEClient {
  id: string;
  res: Response;
}

let clients: SSEClient[] = [];

export const addClient = (userId: string, res: Response) => {
  const newClient = { id: userId, res };
  clients.push(newClient);

  res.write('data: { "connected": true }\n\n');

  return () => {
    clients = clients.filter((client) => client !== newClient);
  };
};

export const emitToUser = (userId: string, event: string, data: any) => {
  const userClients = clients.filter((client) => client.id === userId);
  userClients.forEach((client) => {
    client.res.write(`event: ${event}\n`);
    client.res.write(`data: ${JSON.stringify(data)}\n\n`);
  });
};
