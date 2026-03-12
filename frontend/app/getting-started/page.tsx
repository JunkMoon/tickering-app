"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type User = {
  UserID: number;
  UserName: string;
  UserEmail: string;
};

export default function ErrolPortfolio() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const loggedInUser = localStorage.getItem("user");
    if (loggedInUser) {
      setUser(JSON.parse(loggedInUser));
    }
  }, []);

  const handleLogout = () => {
    localStorage.removeItem("user");
    localStorage.removeItem("chatSession");
    window.location.href = "/";
  };

  return (
    <div className="flex flex-col min-h-screen w-full bg-[url('/PurpleOmbreBG.png')] bg-cover bg-center bg-no-repeat">
      {/* Navigation Header */}
      <nav className="z-50 absolute top-5 left-5 right-5 flex items-center justify-between bg-black/70 px-10 py-4 rounded-full text-zinc-200 shadow-xl">
        <div className="flex items-center gap-20">
          <Link
            href={user ? "/dashboard" : "/"}
            className="hover:text-[#ae97e7] text-2xl"
          >
            ChAi TeaXt
          </Link>
          <div className="flex gap-10 text-2xl">
            <Link href="/about" className="hover:text-[#ae97e7]">
              About
            </Link>
            <Link
              href="/developers"
              className="hover:text-[#ae97e7] text-[#ae97e7]"
            >
              Developers
            </Link>
            <Link href="/help" className="hover:text-[#ae97e7]">
              Help
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-6">
          {user ? (
            <>
              <Link
                href="/user-profile"
                className="text-2xl text-zinc-300 hover:text-[#ae97e7]"
              >
                {user?.UserName}
              </Link>
              <button
                onClick={handleLogout}
                className="cursor-pointer text-lg bg-red-400 hover:bg-red-700 px-4 py-2 rounded-full transition-colors"
              >
                Logout
              </button>
            </>
          ) : (
            <div className="flex items-center gap-4">
              <Link
                href="/login"
                className="text-2xl bg-[#ae97e7] hover:bg-[#5e17eb] px-4 py-2 rounded-full transition-colors"
              >
                Log In
              </Link>
              <Link
                href="/signup"
                className="text-2xl bg-[#ae97e7] hover:bg-[#5e17eb] px-4 py-2 rounded-full transition-colors"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      </nav>

      <div className="flex-1 pt-32 px-10 pb-16 text-zinc-200">
        <header className="text-center mb-16">
          <h1 className="text-5xl text-white text-glow mb-4">Errol Luna</h1>
          <p className="text-xl">Undergraduate IT Student | Aspiring Project Manager</p>
        </header>

        {/* About Me */}
        <InfoCard title="About Me">
          Hello, my name is Errol Melvyn Luna. I am an undergraduate student in the IT
          program at the University of Washington.
        </InfoCard>

        {/* Skills */}
        <InfoCard title="Skills">
          <table className="w-full border-[#ae97e7] mb-6">
            <thead className="bg-black/70">
              <tr>
                <th className="px-4 py-2">Skill</th>
                <th className="px-4 py-2">Proficiency</th>
                <th className="px-4 py-2">Experience</th>
              </tr>
            </thead>
            <tbody>
              {[
                // TODO: Replace with Errol's actual skills
                ["Java", "Basic", "1 Year"],
                ["HTML", "Basic", "2 Years"],
                ["C#", "Basic", "6 Months"],
                ["PowerPoint", "Proficient", "6 Years"],
                ["MS Project", "Proficient", "1 Year"],
                ["Excel", "Proficient", "6 Years"],
              ].map(([skill, level, exp]) => (
                <tr key={skill}>
                  <td className="bg-black/40 border border-[#ae97e7]/20 px-4 py-2">{skill}</td>
                  <td className="bg-black/40 border border-[#ae97e7]/20 px-4 py-2">{level}</td>
                  <td className="bg-black/40 border border-[#ae97e7]/20 px-4 py-2">{exp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </InfoCard>

        {/* Projects */}
        <InfoCard title="Projects">
          <ol className="list-decimal pl-6 space-y-2">
            <li>
              <p>
                <Link
                  href="https://lilybuif.github.io/AYSAKentAcademyWebsite/aboutus.html"
                  className="hover:text-[#ae97e7]"
                >
                  AYSA Kent Website
                </Link>
              </p>
              Apr 2025 – May 2025 <br />
              Part of a team called the Kickstart Crew where we made a clean and functional
              website for AYSA Kent to help them with registration and donations.
            </li>
            <li>
              <p>
                <Link
                  href="https://joshsimp-uw.github.io/SeattleSports/index.html"
                  className="hover:text-[#ae97e7]"
                >
                  Seattle Sports Web Page
                </Link>
              </p>
              Jan 2025 – Mar 2025 <br />
              Worked with a team of 4 to design a web page for our web development class.
            </li>
          </ol>
        </InfoCard>

        {/* Contact */}
        <InfoCard title="Contacts">
          <ul className="Contacts">
            <li>
              <p>
                Email:{" "}
                <a
                  href="mailto:elunasy02@gmail.com?subject=Inquiry&body="
                  className="underline hover:text-[#ae97e7]"
                >
                  elunasy02@gmail.com
                </a>
              </p>
            </li>
            <li>
              <p>
                GitHub:{" "}
                <a
                  href="https://github.com/JunkMoon"
                  target="_blank"
                  className="underline hover:text-[#ae97e7]"
                >
                  github.junkmoon
                </a>
              </p>
            </li>
            <li>
              <p>
                LinkedIn:{" "}
                <a
                  href="https://www.linkedin.com/in/errol-melvyn-luna-30524b207/"
                  target="_blank"
                  className="underline hover:text-[#ae97e7]"
                >
                  linkedin.errolmelvynluna
                </a>
              </p>
            </li>
          </ul>
        </InfoCard>
      </div>

      {/* Footer */}
      <footer className="w-full py-8 px-6 bg-black/70 text-zinc-200">
        <div className="mx-auto flex flex-col justify-between items-center gap-6">
          <div className="flex gap-10 text-xl">
            <Link href="/about" className="hover:text-[#ae97e7]">
              About
            </Link>
            <Link href="/developers" className="hover:text-[#ae97e7]">
              Developers
            </Link>
            <Link href="/help" className="hover:text-[#ae97e7]">
              Help
            </Link>
          </div>
        </div>
        <div className="mt-8 text-center text-zinc-400 text-sm">
          &copy; {new Date().getFullYear()} ChAi TeaXt AI Help Desk System. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-black/70 p-7 shadow-xl mb-8">
      <h2 className="mb-3 text-2xl text-white">{title}</h2>
      <div className="text-white/90 leading-relaxed">{children}</div>
    </section>
  );
}