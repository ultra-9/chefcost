/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Plus, Trash2, FileDown, Utensils, Calculator, RefreshCw, Search, Loader2, Image as ImageIcon, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { GoogleGenAI } from "@google/genai";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface Ingredient {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  unit: string;
  isLoadingPrice?: boolean;
}

const UNITS = ['g', 'kg', 'ml', 'l', 'oz', 'lb', 'unit', 'cup', 'tsp', 'tbsp'];

export default function App() {
  const [dishName, setDishName] = useState('New Recipe');
  const [dishImage, setDishImage] = useState<string | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [ingredients, setIngredients] = useState<Ingredient[]>([
    { id: crypto.randomUUID(), name: '', unitPrice: 0, quantity: 0, unit: 'g' }
  ]);

  const addIngredient = () => {
    setIngredients([
      ...ingredients,
      { id: crypto.randomUUID(), name: '', unitPrice: 0, quantity: 0, unit: 'g' }
    ]);
  };

  const removeIngredient = (id: string) => {
    if (ingredients.length > 1) {
      setIngredients(ingredients.filter((ing) => ing.id !== id));
    } else {
      setIngredients([{ id: crypto.randomUUID(), name: '', unitPrice: 0, quantity: 0, unit: 'g' }]);
    }
  };

  const updateIngredient = (id: string, field: keyof Ingredient, value: any) => {
    setIngredients(
      ingredients.map((ing) => (ing.id === id ? { ...ing, [field]: value } : ing))
    );
  };

  const fetchReferencePrice = async (id: string, name: string) => {
    if (!name.trim()) return;

    updateIngredient(id, 'isLoadingPrice', true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Find the current reference price for "${name}" in Thailand (specifically Makro PRO or similar wholesale prices). 
        Provide the price in Thai Baht (฿) per common unit (e.g., per kg, per pack). 
        Return ONLY a JSON object with the following structure: { "price": number, "unit": string, "source": string }. 
        Example: { "price": 145.0, "unit": "kg", "source": "Makro PRO" }`,
        config: {
          tools: [{ googleSearch: {} }],
          responseMimeType: "application/json"
        },
      });

      const data = JSON.parse(response.text || '{}');
      if (data.price) {
        updateIngredient(id, 'unitPrice', data.price);
        // If the unit matches one of our units, we could update it too, but let's keep it simple
      }
    } catch (error) {
      console.error('Error fetching price:', error);
    } finally {
      updateIngredient(id, 'isLoadingPrice', false);
    }
  };

  const generateIllustration = async () => {
    if (!dishName.trim()) return;
    setIsGeneratingImage(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const ingredientList = ingredients.map(i => i.name).filter(Boolean).join(', ');
      const prompt = `A professional, high-quality food illustration of a dish named "${dishName}". ${ingredientList ? `Ingredients include: ${ingredientList}.` : ''} Style: clean, appetizing, minimalist, studio lighting, top-down or 45-degree angle. No text in the image.`;
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ parts: [{ text: prompt }] }],
        config: {
          imageConfig: {
            aspectRatio: "1:1"
          }
        }
      });

      const candidates = (response as any).candidates;
      if (candidates && candidates[0]?.content?.parts) {
        for (const part of candidates[0].content.parts) {
          if (part.inlineData) {
            const base64Data = part.inlineData.data;
            setDishImage(`data:image/png;base64,${base64Data}`);
            break;
          }
        }
      }
    } catch (error) {
      console.error('Error generating image:', error);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const totalCost = useMemo(() => {
    return ingredients.reduce((sum, ing) => sum + ing.unitPrice * ing.quantity, 0);
  }, [ingredients]);

  const exportToPDF = () => {
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(20);
    doc.text('Recipe Cost Analysis', 14, 22);
    
    doc.setFontSize(12);
    doc.setTextColor(100);
    doc.text(`Dish: ${dishName}`, 14, 32);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, 38);

    if (dishImage) {
      try {
        doc.addImage(dishImage, 'PNG', 150, 10, 45, 45);
      } catch (e) {
        console.error('Error adding image to PDF:', e);
      }
    }

    // Table
    const tableData = ingredients.map((ing) => [
      ing.name || 'Unnamed Ingredient',
      ing.quantity.toString(),
      ing.unit,
      `฿${ing.unitPrice.toFixed(2)}`,
      `฿${(ing.unitPrice * ing.quantity).toFixed(2)}`
    ]);

    autoTable(doc, {
      startY: 45,
      head: [['Ingredient', 'Qty', 'Unit', 'Unit Price', 'Total']],
      body: tableData,
      foot: [['', '', '', 'Total Cost:', `฿${totalCost.toFixed(2)}`]],
      theme: 'grid',
      headStyles: { fillColor: [31, 41, 55] },
      footStyles: { fillColor: [243, 244, 246], textColor: [31, 41, 55], fontStyle: 'bold' }
    });

    doc.save(`${dishName.replace(/\s+/g, '_')}_cost.pdf`);
  };

  const reset = () => {
    if (window.confirm('Clear all ingredients?')) {
      setIngredients([{ id: crypto.randomUUID(), name: '', unitPrice: 0, quantity: 0, unit: 'g' }]);
      setDishName('New Recipe');
      setDishImage(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-slate-900 font-sans p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <header className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-slate-900 p-2.5 rounded-xl shadow-lg shadow-slate-200">
              <Utensils className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">ChefCost</h1>
              <p className="text-sm text-slate-500">Professional Food Cost Calculator</p>
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={reset}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Reset
            </button>
            <button
              onClick={exportToPDF}
              className="flex items-center gap-2 bg-slate-900 text-white px-5 py-2.5 rounded-xl font-medium hover:bg-slate-800 transition-all shadow-md active:scale-95"
            >
              <FileDown className="w-4 h-4" />
              Export PDF
            </button>
          </div>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Inputs */}
          <div className="lg:col-span-2 space-y-6">
            <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Recipe Name</label>
                  <input
                    type="text"
                    value={dishName}
                    onChange={(e) => setDishName(e.target.value)}
                    className="w-full text-xl font-semibold bg-transparent border-none focus:ring-0 p-0 placeholder:text-slate-300"
                    placeholder="Enter dish name..."
                  />
                </div>
                <div className="flex items-center gap-3">
                  {dishImage && (
                    <div className="relative group">
                      <img 
                        src={dishImage} 
                        alt="Dish illustration" 
                        className="w-16 h-16 rounded-lg object-cover border border-slate-200 shadow-sm"
                        referrerPolicy="no-referrer"
                      />
                      <button 
                        onClick={() => setDishImage(null)}
                        className="absolute -top-2 -right-2 bg-white border border-slate-200 rounded-full p-1 shadow-sm opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-3 h-3 text-slate-400" />
                      </button>
                    </div>
                  )}
                  <button
                    onClick={generateIllustration}
                    disabled={isGeneratingImage || !dishName}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-all disabled:opacity-50"
                  >
                    {isGeneratingImage ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-500" />
                    )}
                    {dishImage ? 'Regenerate' : 'Generate Illustration'}
                  </button>
                </div>
              </div>

              <div className="p-6">
                <div className="hidden md:grid grid-cols-12 gap-4 mb-4 px-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  <div className="col-span-5">Ingredient</div>
                  <div className="col-span-2 text-center">Qty</div>
                  <div className="col-span-2 text-center">Unit Price</div>
                  <div className="col-span-2 text-right">Total</div>
                  <div className="col-span-1"></div>
                </div>

                <div className="space-y-3">
                  <AnimatePresence initial={false}>
                    {ingredients.map((ing, index) => (
                      <motion.div
                        key={ing.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 p-3 rounded-xl border border-slate-100 hover:border-slate-200 hover:bg-slate-50/50 transition-all group"
                      >
                        <div className="col-span-1 md:col-span-5 flex gap-2">
                          <input
                            type="text"
                            placeholder="Ingredient name"
                            value={ing.name}
                            onChange={(e) => updateIngredient(ing.id, 'name', e.target.value)}
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-slate-900/5 focus:border-slate-900 outline-none transition-all"
                          />
                          <button
                            onClick={() => fetchReferencePrice(ing.id, ing.name)}
                            disabled={ing.isLoadingPrice || !ing.name}
                            className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all disabled:opacity-50"
                            title="Get reference price from Makro PRO"
                          >
                            {ing.isLoadingPrice ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Search className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        
                        <div className="col-span-1 md:col-span-2 flex gap-1">
                          <input
                            type="number"
                            placeholder="0"
                            value={ing.quantity || ''}
                            onChange={(e) => updateIngredient(ing.id, 'quantity', parseFloat(e.target.value) || 0)}
                            className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-slate-900/5 focus:border-slate-900 outline-none transition-all text-center"
                          />
                          <select
                            value={ing.unit}
                            onChange={(e) => updateIngredient(ing.id, 'unit', e.target.value)}
                            className="bg-white border border-slate-200 rounded-lg px-1 py-2 text-xs focus:ring-2 focus:ring-slate-900/5 focus:border-slate-900 outline-none transition-all"
                          >
                            {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </div>

                        <div className="col-span-1 md:col-span-2 relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">฿</span>
                          <input
                            type="number"
                            placeholder="0.00"
                            value={ing.unitPrice || ''}
                            onChange={(e) => updateIngredient(ing.id, 'unitPrice', parseFloat(e.target.value) || 0)}
                            className="w-full bg-white border border-slate-200 rounded-lg pl-6 pr-3 py-2 text-sm focus:ring-2 focus:ring-slate-900/5 focus:border-slate-900 outline-none transition-all text-center"
                          />
                        </div>

                        <div className="col-span-1 md:col-span-2 flex items-center justify-end font-mono text-sm font-medium text-slate-600">
                          ฿{(ing.unitPrice * ing.quantity).toFixed(2)}
                        </div>

                        <div className="col-span-1 md:col-span-1 flex items-center justify-end">
                          <button
                            onClick={() => removeIngredient(ing.id)}
                            className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                            title="Remove ingredient"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>

                <button
                  onClick={addIngredient}
                  className="mt-6 w-full flex items-center justify-center gap-2 py-3 border-2 border-dashed border-slate-200 rounded-xl text-slate-400 hover:text-slate-600 hover:border-slate-300 hover:bg-slate-50 transition-all font-medium"
                >
                  <Plus className="w-4 h-4" />
                  Add Ingredient
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Summary */}
          <div className="lg:col-span-1">
            <div className="sticky top-8 space-y-6">
              <section className="bg-slate-900 text-white rounded-2xl p-8 shadow-xl shadow-slate-200 relative overflow-hidden">
                <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
                  <Calculator className="w-32 h-32" />
                </div>
                
                <div className="relative z-10">
                  <h2 className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400 mb-6">Total Dish Cost</h2>
                  <div className="flex items-baseline gap-1 mb-8">
                    <span className="text-2xl font-light text-slate-400">฿</span>
                    <span className="text-6xl font-bold tracking-tighter">{totalCost.toFixed(2)}</span>
                  </div>

                  <div className="space-y-4 pt-6 border-t border-white/10">
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400">Ingredients Count</span>
                      <span className="font-medium">{ingredients.length}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-slate-400">Avg. Cost / Ingredient</span>
                      <span className="font-medium">฿{(totalCost / (ingredients.length || 1)).toFixed(2)}</span>
                    </div>
                  </div>
                </div>
              </section>

              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h3 className="text-sm font-bold text-slate-900 mb-4">Quick Tips</h3>
                <ul className="space-y-3 text-xs text-slate-500 leading-relaxed">
                  <li className="flex gap-2">
                    <span className="text-slate-900 font-bold">•</span>
                    Click the <Search className="w-3 h-3 inline" /> icon to get reference prices from Makro PRO.
                  </li>
                  <li className="flex gap-2">
                    <span className="text-slate-900 font-bold">•</span>
                    Include all components including garnishes and seasonings.
                  </li>
                  <li className="flex gap-2">
                    <span className="text-slate-900 font-bold">•</span>
                    Use consistent units (e.g., all weight in grams) for better accuracy.
                  </li>
                  <li className="flex gap-2">
                    <span className="text-slate-900 font-bold">•</span>
                    Export your recipe to PDF to keep a physical log for your kitchen.
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

