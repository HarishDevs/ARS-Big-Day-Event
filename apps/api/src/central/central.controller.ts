import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res } from '@nestjs/common';
import { centralChangeSchema, giftStockSchema, pageSchema, purchaseCreateSchema, purchaseUpdateSchema, reasonSchema, receiptSchema, supplierSchema } from '@bigday/validation';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { Admin, RequirePermission, type AdminAccess } from '../access/access.js';
import { listSchema, type ListQuery } from '../common/list.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CentralStockService } from './central-stock.service.js';
import { PurchasesService } from './purchases.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);
const day = z.preprocess(v => v || undefined, z.iso.date('Enter a valid date.').optional());
const stockSchema = listSchema.extend({ level: z.enum(['OK', 'LOW', 'OUT']).optional() });
const search = z.string().trim().max(100).default('');
const ledgerSchema = pageSchema.extend({ search, giftId: z.uuid().optional(), type: z.enum(['OPENING', 'RECEIVE', 'RECEIVE_REVERSAL', 'ADJUST', 'DAMAGE', 'WRITE_OFF', 'DISPOSE']).optional(), from: day, to: day });
const purchasesSchema = pageSchema.extend({ search, supplierId: z.uuid().optional(), status: z.enum(['ORDERED', 'PARTLY_RECEIVED', 'RECEIVED', 'CANCELLED']).optional() });
type Of<S extends z.ZodType> = z.output<S>;

/** In-house stock, suppliers and purchases. For the people who buy gifts, not for dealers. */
@Controller('admin')
export class CentralController {
  constructor(private readonly stock: CentralStockService, private readonly purchases: PurchasesService) {}

  @RequirePermission('central.view') @Get('central/stock')
  list(@Query(new ZodPipe(stockSchema)) q: Of<typeof stockSchema>) { return this.stock.list(q); }
  @RequirePermission('central.view') @Get('central/ledger')
  ledger(@Query(new ZodPipe(ledgerSchema)) q: Of<typeof ledgerSchema>) { return this.stock.ledger(q); }
  @RequirePermission('central.view') @Get('central/check')
  check() { return this.stock.check(); }
  @RequirePermission('central.manage') @Post('central/change') @HttpCode(200)
  change(@Body(new ZodPipe(centralChangeSchema)) body: Of<typeof centralChangeSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.stock.change(body, admin, req); }
  @RequirePermission('central.manage') @Put('central/gifts/:id')
  details(@Id() id: string, @Body(new ZodPipe(giftStockSchema)) body: Of<typeof giftStockSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.stock.details(id, body, admin, req); }

  @RequirePermission('central.view') @Get('suppliers')
  suppliers(@Query(new ZodPipe(listSchema)) q: ListQuery) { return this.purchases.suppliers(q); }
  @RequirePermission('central.manage') @Post('suppliers')
  addSupplier(@Body(new ZodPipe(supplierSchema)) body: Of<typeof supplierSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.saveSupplier(null, body, admin, req); }
  @RequirePermission('central.manage') @Put('suppliers/:id')
  editSupplier(@Id() id: string, @Body(new ZodPipe(supplierSchema)) body: Of<typeof supplierSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.saveSupplier(id, body, admin, req); }

  @RequirePermission('central.view') @Get('purchases')
  purchaseList(@Query(new ZodPipe(purchasesSchema)) q: Of<typeof purchasesSchema>) { return this.purchases.list(q); }
  @RequirePermission('central.view') @Get('purchases/:id')
  purchase(@Id() id: string) { return this.purchases.one(id); }
  @RequirePermission('central.manage') @Post('purchases')
  create(@Body(new ZodPipe(purchaseCreateSchema)) body: Of<typeof purchaseCreateSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.create(body, admin, req); }
  @RequirePermission('central.manage') @Put('purchases/:id')
  update(@Id() id: string, @Body(new ZodPipe(purchaseUpdateSchema)) body: Of<typeof purchaseUpdateSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.update(id, body, admin, req); }
  @RequirePermission('central.manage') @Post('purchases/:id/cancel') @HttpCode(200)
  cancel(@Id() id: string, @Body(new ZodPipe(reasonSchema)) { reason }: Of<typeof reasonSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.cancel(id, reason, admin, req); }
  @RequirePermission('central.manage') @Post('purchases/:id/receipts') @HttpCode(200)
  receive(@Id() id: string, @Body(new ZodPipe(receiptSchema)) body: Of<typeof receiptSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.receive(id, body, admin, req); }
  @RequirePermission('central.manage') @Post('purchases/:id/receipts/:receiptId/reverse') @HttpCode(200)
  reverse(@Id() id: string, @Id('receiptId') receiptId: string, @Body(new ZodPipe(reasonSchema)) { reason }: Of<typeof reasonSchema>, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.reverse(id, receiptId, reason, admin, req); }

  /** The body is the file itself. app.ts limits its size. */
  @RequirePermission('central.manage') @Put('purchases/:id/invoice')
  saveInvoice(@Id() id: string, @Admin() admin: AdminAccess, @Req() req: Request) { return this.purchases.saveInvoice(id, req.body, admin, req); }
  /** Always a download: a file from outside is never opened as a page of this site. */
  @RequirePermission('central.view') @Get('purchases/:id/invoice')
  async invoice(@Id() id: string, @Res() res: Response): Promise<void> {
    const { name, type, bytes } = await this.purchases.invoice(id);
    res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    res.send(bytes);
  }
}
