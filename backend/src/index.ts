import express from 'express';
import cors from 'cors';
import { config } from './config';
import { errorHandler } from './middleware/error-handler';

// Route imports
import authRoutes from './routes/auth.routes';
import workspaceRoutes from './routes/workspace.routes';
import scanRoutes from './routes/scan.routes';
import dashboardRoutes from './routes/dashboard.routes';
import integrationsRoutes from './routes/integrations.routes';
import aioRoutes from './routes/aio.routes';
import onboardingRoutes from './routes/onboarding.routes';

const app = express();

// Middleware
app.use(cors({
  origin: config.frontendUrl,
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/scan', scanRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/integrations', integrationsRoutes);
app.use('/api/aio', aioRoutes);
app.use('/api/onboarding', onboardingRoutes);

// Error handler
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`[backend] Server running on port ${config.port}`);
  console.log(`[backend] CORS enabled for ${config.frontendUrl}`);
});

export default app;
