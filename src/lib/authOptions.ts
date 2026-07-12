import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { bootstrapOrganization } from '@/lib/orgBootstrap';

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
        });
        if (!user) return null;
        const valid = await bcrypt.compare(credentials.password, user.password);
        if (!valid) return null;
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          departmentId: user.departmentId,
        };
      },
    }),
  ],
  session: { strategy: 'jwt' },
  callbacks: {
    // First-time Google sign-in has no organization to join — bootstrap a
    // new one for them (same "new identity = new tenant admin" pattern as
    // the regular signup form's organizationName path).
    async signIn({ user, account }) {
      if (account?.provider === 'google' && user.email) {
        const existing = await prisma.user.findUnique({ where: { email: user.email } });
        if (!existing) {
          const displayName = user.name || 'Google User';
          const baseSlug = displayName.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'org';
          let slug = baseSlug;
          let suffix = 1;
          while (await prisma.organization.findUnique({ where: { slug } })) {
            slug = `${baseSlug}-${++suffix}`;
          }
          const org = await prisma.organization.create({ data: { name: `${displayName}'s Organization`, slug } });
          await bootstrapOrganization(org.id);
          await prisma.user.create({
            data: {
              organizationId: org.id,
              email: user.email,
              name: displayName,
              password: '', // OAuth users have no password
              role: 'ADMIN',
            },
          });
        }
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        const dbUser = await prisma.user.findUnique({ where: { email: user.email } });
        if (dbUser) {
          token.id = dbUser.id;
          token.role = dbUser.role;
          token.departmentId = dbUser.departmentId;
          token.organizationId = dbUser.organizationId;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const u = session.user as typeof session.user & { id?: string; role?: string; departmentId?: string | null; organizationId?: string };
        u.id = token.id as string;
        u.role = token.role as string;
        u.departmentId = token.departmentId as string | null;
        u.organizationId = token.organizationId as string;
      }
      return session;
    },
  },
  pages: {
    signIn: '/login',
  },
  secret: process.env.NEXTAUTH_SECRET,
};
