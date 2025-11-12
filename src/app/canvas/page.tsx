'use client';

import React, { ChangeEvent } from 'react';
// import PropTypes from 'prop-types';
// import cn from 'classnames';
import style from './style.module.css';
import {
    buildRgb,
    calculateColorDifference,
    orderByLuminance,
    // quantization
} from '@/app/canvas/helpers/rgbHelper';
import { convertRGBtoHSL, hslToHex, rgbToHex } from '@/app/canvas/helpers/colorConvertationHelper';
import Tone from '@/components/Tone';

interface Color {
    r: number;
    g: number;
    b: number;
}

const Canvas: React.FC = () => {
    const [currentImageData, setCurrentImageData] = React.useState<ImageData | null>(null);
    const [currentColor, setCurrentColor] = React.useState<string | null>(null);
    const [savedColors, setSavedColors] = React.useState<string[]>([]);
    const canvasRef = React.useRef<HTMLCanvasElement>(null);
    
    const buildPalette = (colorsList: Color[]) => {
        const paletteContainer = document.getElementById("palette");
        const complementaryContainer = document.getElementById("complementary");
        if (paletteContainer && complementaryContainer) {
            paletteContainer.innerHTML = "";
            complementaryContainer.innerHTML = "";
            
            const orderedByColor = orderByLuminance(colorsList);
            const hslColors = convertRGBtoHSL(orderedByColor);
            
            for (let i = 0; i < orderedByColor.length; i++) {
                const hexColor = rgbToHex(orderedByColor[i]);
                
                const hexColorComplementary = hslToHex(hslColors[i]);
                
                if (i > 0) {
                    const difference = calculateColorDifference(
                        orderedByColor[i],
                        orderedByColor[i - 1]
                    );
                    
                    if (difference < 120) {
                        continue;
                    }
                }
                
                const colorElement = document.createElement("div");
                colorElement.style.backgroundColor = hexColor;
                colorElement.appendChild(document.createTextNode(hexColor));
                
                paletteContainer.appendChild(colorElement);
                
                if (hslColors[i].h) {
                    const complementaryElement = document.createElement("div");
                    complementaryElement.style.backgroundColor = `hsl(${hslColors[i].h},${hslColors[i].s}%,${hslColors[i].l}%)`;
                    
                    complementaryElement.appendChild(
                        document.createTextNode(hexColorComplementary)
                    );
                    
                    complementaryContainer.appendChild(complementaryElement);
                }
            }
        }
    };
    
    const main = (e: ChangeEvent<HTMLInputElement>) => {
        const value = e.target.files;
        if (value && value.length > 0) {
            const image = new Image();
            const file = value[0];
            const fileReader = new FileReader();
            
            fileReader.onload = () => {
                image.onload = () => {
                    const canvas = canvasRef.current;
                    if (canvas) {
                        canvas.width = 500 * (image.width / image.height);
                        canvas.height = 500;
                        const ctx = canvas.getContext(`2d`);
                        if (ctx) {
                            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
                            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                            setCurrentImageData(imageData);
                            buildPalette(buildRgb(imageData.data));
                        }
                    }
                };
                image.src = fileReader.result as string;
            };
            fileReader.readAsDataURL(file);
        }
    };
    
    const extractColor = (e: React.MouseEvent<HTMLCanvasElement, MouseEvent>) => {
        if (!canvasRef.current || !currentImageData) {
            return;
        }
        
        const rect = canvasRef.current.getBoundingClientRect();
        const x = Math.round(e.clientX - rect.left);
        const y = Math.round(e.clientY - rect.top);
        
        const pixel = currentImageData.data.slice((y * currentImageData.width + x) * 4, (y * currentImageData.width + x) * 4 + 4);
        const rgbPixelData: Color = { r: pixel[0], g: pixel[1], b: pixel[2] };
        
        setCurrentColor(rgbToHex(rgbPixelData));
    };
    
    const saveCurrentColor = () => {
        if (currentColor && !savedColors.includes(currentColor)) {
            setSavedColors([...savedColors, currentColor]);
        }
    };
    
    const deleteColor = (color: string) => {
        setSavedColors(savedColors.filter(savedColor => color !== savedColor));
    };
    
    return (
        <div className={style.canvasContainer}>
            <input type="file" id="imgfile" accept="image/png, image/jpeg" onChange={main} />
            <canvas
                ref={canvasRef}
                id="canvas"
                onMouseMove={extractColor}
                onClick={saveCurrentColor}
                className={style.canvas}
            />
            <div className={style.colors}>
                {currentColor && (
                    <Tone color={currentColor} onClick={saveCurrentColor}>
                        {currentColor}
                    </Tone>
                )}
                <br />
                {savedColors.map(color => (
                    <Tone key={color} color={color} onClick={() => deleteColor(color)}>
                        {color}
                    </Tone>
                ))}
            </div>
        </div>
    );
};

export default Canvas;